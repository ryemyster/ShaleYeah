import { createHash } from "node:crypto";
import type { SourcePrincipal } from "@shaleyeah/connectors";
import { validateContract } from "@shaleyeah/contracts";
import {
	locateQuote,
	quoteFields,
	reviewJson,
	sameRef,
	type TaskPacket,
	type TaskSourceOptions,
	TaskSourceService,
} from "@shaleyeah/sdk";
import { z } from "zod";
import {
	buildLegalMemo,
	joinCorpora,
	type LegalCorpus,
	legalDraftSchema,
	legalProvisionApplicability,
	legalRefSchema,
	parseLegalInputs,
} from "./legal-memo.js";

export { legalRefSchema } from "./legal-memo.js";

const provisionSchema = z.object({ documentRef: legalRefSchema, sectionId: legalRefSchema.shape.id }).strict();
const quotationSchema = provisionSchema.extend(quoteFields);
type LegalReference = z.infer<typeof legalRefSchema>;
type Quotation = z.infer<typeof quotationSchema>;
export type LegalServiceOptions = TaskSourceOptions;
/** The settings that name the matter, the checklist and the documents. */
export const references = ["matterSourceRef", "policySourceRef", "corpusSourceRef"] as const;
type Packet = TaskPacket<(typeof references)[number]>;
/** The matter, the checklist and the documents, and up to 13 further files of documents, such as regulations. */
const MAX_SOURCES = 16;
export class LegalServiceError extends Error {
	constructor(
		public readonly code: string,
		/** Which part is meant. Only numbers that the caller gave, never a value or a path. */
		where = "",
	) {
		super(`Legal source work blocked: ${code}${where && ` (${where})`}`);
	}
}
function deny(code: string): never {
	throw new LegalServiceError(code);
}
const provisionKey = (value: z.infer<typeof provisionSchema>) =>
	JSON.stringify([value.documentRef.id, value.documentRef.revision, value.sectionId]);

/** Current operator material and scoped rights precede every useful analysis or private draft. */
export class LegalMemoService extends TaskSourceService<(typeof references)[number]> {
	constructor(options: LegalServiceOptions) {
		super(options, {
			references,
			maxSources: MAX_SOURCES,
			formats: ["json"],
			scopes: ["legal:read", "source:read"],
			refuse: (code) => new LegalServiceError(code),
		});
	}
	private async load(reference: unknown, who: SourcePrincipal, operation: "read" | "export", signal?: AbortSignal) {
		const packet = await this.sources.load(reference, who, operation, signal);
		const content = (name: (typeof references)[number]) => this.sources.json(this.sources.named(packet, name));
		const { matterSourceRef, policySourceRef } = packet.config;
		const files = packet.snapshots
			.filter(({ source: { artifact } }) => ![matterSourceRef, policySourceRef].some((ref) => sameRef(artifact, ref)))
			.map((snapshot) => ({ source: snapshot.source, content: this.sources.json(snapshot) }));
		const corpus = joinCorpora(files.map((file) => file.content));
		const inputs = parseLegalInputs(content("matterSourceRef"), corpus, content("policySourceRef"));
		const applicability = legalProvisionApplicability(inputs.matter, inputs.corpus);
		return {
			...packet,
			matter: inputs.matter,
			corpus: inputs.corpus,
			scopePolicy: inputs.policy,
			applicability,
			// The content was checked above, so every file has documents.
			files: files.map(({ source, content }) => ({ source, documents: (content as LegalCorpus).documents })),
			applicabilityIndex: new Map(applicability.map((row) => [provisionKey(row), row])),
		};
	}
	private publicPacket(packet: Packet) {
		return {
			...this.sources.provenance(packet),
			sourceArtifact: this.sources.named(packet, "corpusSourceRef").source,
		};
	}
	private provision(
		packet: Awaited<ReturnType<LegalMemoService["load"]>>,
		reference: unknown,
		refuse = (code: string) => new LegalServiceError(code),
	) {
		const ref = provisionSchema.parse(reference);
		const document = packet.corpus.documents.find((d) => sameRef(d.documentRef, ref.documentRef));
		const section = document?.sections.find((s) => s.sectionId === ref.sectionId);
		if (!document || !section) throw refuse("provision_unavailable");
		const applicability = packet.applicabilityIndex.get(provisionKey(ref))!;
		return { document, section, applicability };
	}
	/** The file that a document came in. */
	private holder({ files }: Awaited<ReturnType<LegalMemoService["load"]>>, documentRef: LegalReference) {
		const file = files.find(({ documents }) => documents.some((d) => sameRef(d.documentRef, documentRef)));
		return file?.source ?? deny("provision_unavailable");
	}
	async inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		return this.sources.deliver(
			packet,
			{
				...this.publicPacket(packet),
				matter: packet.matter,
				policy: packet.scopePolicy,
				documents: packet.corpus.documents.map((d) => ({
					documentRef: d.documentRef,
					title: d.title,
					sourceKind: d.sourceKind,
					sourceUri: d.sourceUri,
					sections: d.sections.map((s) => ({ sectionId: s.sectionId, byteLength: Buffer.byteLength(s.text, "utf8") })),
				})),
				applicability: packet.applicability,
				reviewStatus: "unreviewed",
				legalClearance: false,
			},
			signal,
		);
	}
	async compare(reference: unknown, selections: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const selected = z.array(provisionSchema).min(1).max(32).parse(selections);
		if (new Set(selected.map(provisionKey)).size !== selected.length) deny("duplicate_selection");
		const packet = await this.load(reference, who, "read", signal);
		return this.sources.deliver(
			packet,
			{
				...this.publicPacket(packet),
				provisions: selected.map((ref) => {
					const { document, section, applicability } = this.provision(packet, ref);
					return {
						documentRef: document.documentRef,
						sectionId: section.sectionId,
						title: document.title,
						sourceKind: document.sourceKind,
						sourceUri: document.sourceUri,
						byteLength: Buffer.byteLength(section.text, "utf8"),
						applicability,
					};
				}),
				reviewStatus: "unreviewed",
				legalClearance: false,
			},
			signal,
		);
	}
	async readProvision(
		reference: unknown,
		selected: unknown,
		who: SourcePrincipal,
		offset = 0,
		maxChars = 16000,
		signal?: AbortSignal,
	) {
		this.sources.checkPage(offset, maxChars);
		const selection = provisionSchema.parse(selected);
		const packet = await this.load(reference, who, "read", signal);
		const { document, section, applicability } = this.provision(packet, selection);
		return this.sources.deliver(
			packet,
			{
				taskRef: { id: packet.config.task.id, revision: packet.config.task.revision },
				// The file that holds this section. The others would only fill the context of the employee.
				sourceArtifact: this.holder(packet, document.documentRef),
				documentRef: document.documentRef,
				sectionId: section.sectionId,
				sourceKind: document.sourceKind,
				sourceUri: document.sourceUri,
				applicability,
				...this.sources.page(section.text, offset, maxChars),
			},
			signal,
		);
	}
	private question(packet: Awaited<ReturnType<LegalMemoService["load"]>>, id: string) {
		return (
			packet.matter.questions.find(({ questionRef }) => questionRef.id === id)?.questionRef ?? deny("question_unknown")
		);
	}
	private locate(packet: Awaited<ReturnType<LegalMemoService["load"]>>, selected: Quotation, where = "") {
		const { documentRef, sectionId } = selected;
		const refuse = (code: string) => new LegalServiceError(code, where);
		const { section } = this.provision(packet, { documentRef, sectionId }, refuse);
		return { documentRef, sectionId, ...locateQuote(section.text, selected, refuse) };
	}
	async cite(reference: unknown, selection: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const selected = quotationSchema.parse(selection);
		const packet = await this.load(reference, who, "read", signal);
		const citation = this.locate(packet, selected);
		const applicability = packet.applicabilityIndex.get(provisionKey(selected));
		return this.sources.deliver(packet, { ...this.publicPacket(packet), citation, applicability }, signal);
	}
	/** Draft from what the employee wrote. */
	async compose(reference: unknown, written: unknown, revision: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const { title, issues } = legalDraftSchema.parse(written);
		const workRevision = legalRefSchema.shape.revision.parse(revision);
		const packet = await this.load(reference, who, "export", signal);
		const proposal = {
			version: "0.1.0",
			title,
			issues: issues.map((item, index) => ({
				issueRef: { id: `issue.${index + 1}`, revision: workRevision },
				questionRef: this.question(packet, item.questionId),
				kind: item.kind,
				statement: item.statement,
				citations: item.citations.map((citation, quote) =>
					this.locate(packet, citation, `issue ${index + 1}, citation ${quote + 1}`),
				),
			})),
		};
		return this.drafted(packet, proposal, workRevision, signal);
	}
	/** Draft from a complete proposal, such as the one that a reviewer sees. */
	async draft(reference: unknown, proposal: unknown, revision: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const workRevision = legalRefSchema.shape.revision.parse(revision);
		const packet = await this.load(reference, who, "export", signal);
		return this.drafted(packet, proposal, workRevision, signal);
	}
	private drafted(
		packet: Awaited<ReturnType<LegalMemoService["load"]>>,
		proposal: unknown,
		workRevision: string,
		signal?: AbortSignal,
	) {
		const legal = buildLegalMemo(packet.matter, packet.corpus, packet.scopePolicy, proposal);
		const evidenceIds = packet.snapshots.map((s) => s.source.evidence.id);
		const identity = createHash("sha256").update(reviewJson(packet.config.task.scope)).digest("hex");
		const assumptionId = `assumption.legal.${identity}`;
		const blockers = [
			...(legal.coverage.missingQuestionRefs.length
				? [{ code: "missing_input", message: "Required legal questions are not covered", references: [] }]
				: []),
			...(legal.coverage.missingSources.length
				? [
						{
							code: "missing_input",
							message: "Required cited sources or eligible source anchors are missing",
							references: [],
						},
					]
				: []),
			...(legal.coverage.missingConflictRefs.length
				? [
						{
							code: "conflicting_evidence",
							message: "Declared source conflicts are not retained for counsel",
							references: [],
						},
					]
				: []),
		];
		const work = validateContract({
			contractVersion: "0.1.0",
			kind: "work-product",
			scope: packet.config.task.scope,
			taskRevision: packet.config.task.revision,
			artifact: {
				id: `work.legal.${identity}`,
				revision: workRevision,
				uri: `urn:shaleyeah:legal:${identity}:${encodeURIComponent(workRevision)}`,
			},
			status: blockers.length ? "blocked" : "ready_for_review",
			inputs: packet.config.task.inputs,
			evidence: packet.snapshots.map((s) => s.source.evidence),
			findings: legal.issues.map((issue) => ({
				id: `finding.legal.${createHash("sha256").update(reviewJson(issue.issueRef)).digest("hex")}`,
				basis: "assumed",
				value: issue.statement,
				unit: "proposed-legal-issue",
				evidenceIds,
				assumptionIds: [assumptionId],
				reason: `${issue.kind}: an unreviewed proposal; exact provisions remain in the legal memo`,
			})),
			assumptions: [
				{
					id: assumptionId,
					statement:
						"Source scope and dates are operator-declared. Proposed legal interpretations require qualified human review; citation validity is not legal clearance.",
					evidenceIds,
				},
			],
			uncertainty:
				"A source-backed private issue memo for counsel. No legal clearance, contract approval, redline/signature/filing/waiver authority, compliance certification or capital commitment is granted.",
			blockers,
			review: { status: "unreviewed", decisionRefs: [] },
		});
		if (work.kind !== "work-product") deny("invalid_work");
		return this.sources.deliver(packet, { ...this.publicPacket(packet), work, legal }, signal);
	}
}
