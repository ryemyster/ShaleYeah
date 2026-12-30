import type { SourcePrincipal } from "@shaleyeah/connectors";
import { draftedWork, exactRefSchema, sameRef, type TaskSourceOptions, TaskSourceService } from "@shaleyeah/sdk";
import { z } from "zod";
import {
	buildResearchPacket,
	citeResearch,
	findSection,
	firstWords,
	inspectResearchSources,
	joinCorpora,
	otherDocuments,
	parseResearchInputs,
	questionCoverage,
	type ResearchCorpus,
	researchDraftSchema,
	type SourceGap,
} from "./research-packet.js";

/** The settings that name the plan, the documents and the policy. */
export const references = ["planSourceRef", "corpusSourceRef", "policySourceRef"] as const;
/** The plan, the documents and the policy, and up to 13 further files of documents, such as published ones. */
const MAX_SOURCES = 16;
/** Stands beside the coverage: what a reader could take it for, and what it does not show. */
const COVERAGE_MEANING = {
	sourcesAgree: "unknown",
	agreementMeaning:
		"Only disagreements that the operator declared are listed. Nobody has compared what the documents say.",
	duplicateMeaning:
		"The sections of a duplicate group have the same words. The same report twice is no second confirmation.",
	ageMeaning: "ageInDays counts from publication to the date of the plan. Null means that the date is unknown.",
	wordsMeaning:
		"firstWords is only the start of a document. read_research_evidence has its words: read them before you say what it reports.",
} as const;
/** "partial" alone was read as "a document is missing". */
const STATUS_MEANING = {
	blocked: "A document that a question needs is missing, too old or wrongly dated. A packet cannot be submitted.",
	partial: "Every document that a question needs is here. coverageGaps names something smaller that is open.",
	"ready-for-review":
		"Every document that a question needs is here, with its dates. This says nothing about whether they are right.",
} as const;
/** What is open, in words. A code alone was read as "this document is missing", although it was there. */
const GAP_MEANING: Record<SourceGap, string> = {
	required_source_unavailable: "This document was not supplied, and a question needs it.",
	optional_source_unavailable: "This document was not supplied. No question needs it.",
	publication_date_unknown: "The document is here. Only its date of publication is not stated.",
	data_date_unknown: "The document is here. Only the date of its data is not stated.",
	source_stale: "The document is here. It was published longer ago than the policy allows.",
	future_publication: "The document is here. It is dated after the plan.",
	future_data_date: "The document is here. Its data is dated after the plan.",
	invalid_source_date: "The document is here. It was retrieved after the date of the plan, or before it was published.",
};
/** Stands beside every list of documents. */
const DOCUMENTS_MEANING =
	"Each listed document may be read and quoted, also for a question that is not in the plan. firstWords is only the start of a section: read_research_evidence has the rest.";
/** How a call names a section of a document. */
export const sectionFields = { documentRef: exactRefSchema, sectionId: exactRefSchema.shape.id };
const sectionSchema = z.object(sectionFields).strict();
type Packet = Awaited<ReturnType<ResearchPacketService["load"]>>;

export class ResearchServiceError extends Error {
	constructor(public readonly code: string) {
		super(`Research source work blocked: ${code}`);
	}
}
function deny(code: string): never {
	throw new ResearchServiceError(code);
}

/** Current source bytes and read/export rights precede every useful Research result. */
export class ResearchPacketService extends TaskSourceService<(typeof references)[number]> {
	private readonly now: () => number;
	constructor(options: TaskSourceOptions) {
		super(options, {
			references,
			maxSources: MAX_SOURCES,
			formats: ["json"],
			scopes: ["research:read", "source:read"],
			refuse: (code) => new ResearchServiceError(code),
		});
		this.now = () => (options.clock?.() ?? new Date()).getTime();
	}
	private async load(reference: unknown, who: SourcePrincipal, use: "read" | "export", signal?: AbortSignal) {
		const packet = await this.sources.load(reference, who, use, signal);
		if (packet.snapshots.some(({ source }) => Date.parse(source.retrievedAt) > this.now())) deny("future_source_date");
		const named = (name: (typeof references)[number]) => this.sources.json(this.sources.named(packet, name));
		const { planSourceRef, policySourceRef } = packet.config;
		const files = packet.snapshots
			.filter(({ source: { artifact } }) => ![planSourceRef, policySourceRef].some((ref) => sameRef(artifact, ref)))
			.map((snapshot) => ({ source: snapshot.source, content: this.sources.json(snapshot) }));
		const corpus = joinCorpora(files.map(({ content }) => content));
		const inputs = parseResearchInputs(named("planSourceRef"), corpus, named("policySourceRef"));
		if (Date.parse(inputs.plan.asOf) > this.now()) deny("future_research_date");
		// The content was checked above, so every file has documents.
		const holders = files.map(({ source, content }) => ({ source, documents: (content as ResearchCorpus).documents }));
		return { ...packet, ...inputs, holders };
	}
	/** The questions, and which documents there are and how each section begins. */
	async inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		const documents = packet.corpus.documents.map(({ version: _version, id, revision, sections, ...facts }) => ({
			documentRef: { id, revision },
			...facts,
			sections: sections.map(({ id: sectionId, text }) => ({
				sectionId,
				byteLength: Buffer.byteLength(text),
				firstWords: firstWords(text),
			})),
		}));
		const { plan, policy } = packet;
		const result = {
			...this.sources.provenance(packet),
			plan,
			policy,
			documents,
			documentsMeaning: DOCUMENTS_MEANING,
		};
		return this.sources.deliver(packet, result, signal);
	}
	/** What the documents cover: for each question what is there and how old it is, and what is missing or repeated. */
	async coverage(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		const { plan, corpus, policy } = packet;
		const { coverageGaps, duplicateGroups, status } = inspectResearchSources(plan, corpus, policy);
		const research = {
			status,
			statusMeaning: STATUS_MEANING[status],
			questions: questionCoverage(packet),
			otherDocuments: otherDocuments(packet),
			coverageGaps: coverageGaps.map((gap) => ({
				...gap,
				supplied: corpus.documents.some(({ id }) => id === gap.documentId),
				meaning: GAP_MEANING[gap.code],
			})),
			duplicateGroups,
			disagreements: plan.knownDisagreements,
			...COVERAGE_MEANING,
		};
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), research }, signal);
	}
	/** The file that a document came in. */
	private holder({ holders }: Packet, document: ResearchCorpus["documents"][number]) {
		const file = holders.find(({ documents }) => documents.some((item) => sameRef(item, document)));
		return file?.source ?? deny("source_binding_mismatch");
	}
	async readEvidence(
		reference: unknown,
		selection: unknown,
		who: SourcePrincipal,
		offset = 0,
		maxChars = 16_000,
		signal?: AbortSignal,
	) {
		this.sources.checkPage(offset, maxChars);
		const selected = sectionSchema.parse(selection);
		const packet = await this.load(reference, who, "read", signal);
		const { document, section } = findSection(packet.corpus, selected);
		const { version: _version, id: _id, revision: _revision, sections: _sections, ...facts } = document;
		const { task } = packet.config;
		const result = {
			taskRef: { id: task.id, revision: task.revision },
			// One section comes from one file. The others would only fill the context of the employee.
			sourceArtifact: this.holder(packet, document),
			...selected,
			...facts,
			...this.sources.page(section.text, offset, maxChars),
		};
		return this.sources.deliver(packet, result, signal);
	}
	async cite(reference: unknown, selection: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		const citation = citeResearch(packet.corpus, selection);
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), citation }, signal);
	}
	/** Draft from a complete proposal, such as the one that a reviewer sees. */
	async draft(reference: unknown, proposal: unknown, revision: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		return this.drafted(await this.load(reference, who, "export", signal), proposal, revision, signal);
	}
	/** Draft from what the employee wrote. */
	async compose(reference: unknown, written: unknown, revision: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const { summary, findings, interpretation } = researchDraftSchema.parse(written);
		const packet = await this.load(reference, who, "export", signal);
		/** Whom a quote is about, if it names exactly one of the plan's subjects. */
		const subjectOf = (quote: string) => {
			const named = packet.plan.subjects.filter((subject) => quote.includes(subject));
			return named.length === 1 ? named[0] : null;
		};
		const proposal = {
			version: "0.1.0",
			summary,
			findings: findings.map(({ questionId, ...quotation }, index) => {
				const citation = citeResearch(packet.corpus, quotation, `finding ${index + 1}`);
				const { quote } = citation;
				return { id: `finding.${index + 1}`, questionId, subject: subjectOf(quote), statement: quote, citation };
			}),
			interpretation: interpretation && { status: "unverified", ...interpretation },
		};
		return this.drafted(packet, proposal, revision, signal);
	}
	private drafted(packet: Packet, proposal: unknown, revision: unknown, signal?: AbortSignal) {
		const research = buildResearchPacket(packet.plan, packet.corpus, packet.policy, proposal);
		const evidenceIds = packet.snapshots.map(({ source }) => source.evidence.id);
		const work = draftedWork({
			subject: "research",
			task: packet.config.task,
			revision: exactRefSchema.shape.revision.parse(revision),
			evidence: packet.snapshots.map(({ source }) => source.evidence),
			findings: research.findings.map((finding) => ({
				id: finding.id,
				basis: "measured",
				value: finding.statement,
				unit: "source-reported-excerpt",
				evidenceIds,
				assumptionIds: [],
				reason: "Exact attributed excerpt; not independently verified field truth",
			})),
			assumptions: [],
			uncertainty:
				"Literal source reporting with unresolved disagreements. Relevance and professional truth require separate review; no investment, publication or memory authority.",
			blockers: research.coverageGaps
				.filter((gap) => gap.blocking)
				.map((gap) => ({
					code: "missing_input",
					message: `Research source coverage requires correction: ${gap.code}`,
					references: [],
				})),
		});
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), work, research }, signal);
	}
}
