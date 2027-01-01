import { createHash } from "node:crypto";
import type { SourcePrincipal } from "@shaleyeah/connectors";
import {
	draftedWork,
	exactRefSchema,
	locateQuote,
	quoteFields,
	reviewJson,
	sameRef,
	type TaskSourceOptions,
	TaskSourceService,
	workIdentity,
} from "@shaleyeah/sdk";
import { z } from "zod";
import {
	buildLegalMemo,
	joinCorpora,
	type LegalCorpus,
	legalDraftSchema,
	legalProvisionApplicability,
	namedProvisionSchema,
	parseLegalInputs,
} from "./legal-memo.js";

const quotationSchema = namedProvisionSchema.extend(quoteFields);
type LegalReference = z.infer<typeof exactRefSchema>;
type Quotation = z.infer<typeof quotationSchema>;
type WrittenIssue = z.infer<typeof legalDraftSchema>["issues"][number];
/** The settings that name the matter, the checklist and the documents. */
export const references = ["matterSourceRef", "policySourceRef", "corpusSourceRef"] as const;
/** The matter, the checklist and the documents, and up to 13 further files of documents, such as regulations. */
const MAX_SOURCES = 16;
export class LegalServiceError extends Error {
	/** `help` says in words how to correct the call. It holds names, and never a path or the text of a source. */
	constructor(
		public readonly code: string,
		help?: string,
	) {
		super(help ?? `Legal source work blocked: ${code}`);
	}
}
function deny(code: string): never {
	throw new LegalServiceError(code);
}
interface ExactProvision {
	documentRef: LegalReference;
	sectionId: string;
}
const provisionKey = ({ documentRef, sectionId }: ExactProvision) =>
	JSON.stringify([documentRef.id, documentRef.revision, sectionId]);
const MOST_LISTED = 24;
/** Which sections exist, for a caller who named another one. After a code alone, a model said that the section cannot be read. */
const existing = (documents: LegalCorpus["documents"]) =>
	documents
		.slice(0, MOST_LISTED)
		.map(({ documentRef: { id, revision }, sections }) => {
			const isOnly = documents.filter(({ documentRef }) => documentRef.id === id).length === 1;
			const names = sections.slice(0, MOST_LISTED).map(({ sectionId }) => sectionId);
			return `${isOnly ? id : `${id} ${revision}`} (${names.join(", ")})`;
		})
		.join("; ");
const inWords = (names: string[]) => names.join(", ");

type Packet = Awaited<ReturnType<LegalMemoService["load"]>>;

/** Current operator material and scoped rights precede every useful analysis or private draft. */
export class LegalMemoService extends TaskSourceService<(typeof references)[number]> {
	constructor(options: TaskSourceOptions) {
		super(options, {
			references,
			maxSources: MAX_SOURCES,
			formats: ["json"],
			scopes: ["legal:read", "source:read"],
			refuse: (code, help) => new LegalServiceError(code, help),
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
	private provision(packet: Packet, reference: unknown, where = "") {
		const { documentRef, sectionId } = namedProvisionSchema.parse(reference);
		const { id, revision } = documentRef;
		const { documents } = packet.corpus;
		const named = documents.filter(
			({ documentRef: ref }) => ref.id === id && (revision === undefined || ref.revision === revision),
		);
		const section = named.length === 1 ? named[0].sections.find((item) => item.sectionId === sectionId) : undefined;
		if (!section)
			throw new LegalServiceError(
				"wrong_document_name",
				`${where}no section "${sectionId}" of "${[id, revision].filter(Boolean).join(" ")}" can be found. No document is missing: these documents and sections exist: ${existing(documents)}`,
			);
		const [document] = named;
		const applicability = packet.applicabilityIndex.get(provisionKey({ ...document, sectionId }))!;
		return { document, section, applicability };
	}
	/** The file that a document came in. */
	private holder({ files }: Packet, documentRef: LegalReference) {
		const file = files.find(({ documents }) => documents.some((d) => sameRef(d.documentRef, documentRef)));
		return file?.source ?? deny("provision_unavailable");
	}
	async inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		return this.sources.deliver(
			packet,
			{
				...this.sources.provenance(packet),
				matter: packet.matter,
				policy: packet.scopePolicy,
				documents: packet.corpus.documents,
				applicability: packet.applicability,
			},
			signal,
		);
	}
	/** Without a selection, the sections that the operator declared to be in conflict. */
	async compare(reference: unknown, selections: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const selected = z
			.array(namedProvisionSchema)
			.max(32)
			.parse(selections ?? []);
		const packet = await this.load(reference, who, "read", signal);
		const declared = packet.scopePolicy.conflicts.flatMap(({ provisions }) => provisions);
		const provisions = (selected.length ? selected : declared).map((item, index) =>
			this.provision(packet, item, `section ${index + 1}: `),
		);
		const keys = provisions.map(({ document, section }) => provisionKey({ ...document, sectionId: section.sectionId }));
		if (selected.length && new Set(keys).size !== keys.length) deny("duplicate_selection");
		return this.sources.deliver(
			packet,
			{
				...this.sources.provenance(packet),
				provisions: provisions.filter((_, index) => keys.indexOf(keys[index]) === index),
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
		const packet = await this.load(reference, who, "read", signal);
		const { document, section, applicability } = this.provision(packet, selected);
		return this.sources.deliver(
			packet,
			{
				taskRef: { id: packet.config.task.id, revision: packet.config.task.revision },
				// The file that holds this section. The others would only fill the context of the employee.
				sourceArtifact: this.holder(packet, document.documentRef),
				document,
				section,
				applicability,
				conflicts: packet.scopePolicy.conflicts,
				...this.sources.page(section.text, offset, maxChars),
			},
			signal,
		);
	}
	private locate(packet: Packet, selected: Quotation, where = "") {
		const { documentRef, sectionId } = selected;
		const { document, section } = this.provision(packet, { documentRef, sectionId }, where);
		// Without the words themselves: a refusal does not pass the content guard.
		const help: Record<string, string> = {
			quote_unavailable: `the words in \`quote\` do not stand like this in section ${sectionId} of ${documentRef.id}. read_legal_inputs has its words`,
		};
		const refuse = (code: string) =>
			new LegalServiceError(code, `${where}${help[code] ?? `Legal source work blocked: ${code}`}`);
		return { documentRef: document.documentRef, sectionId, ...locateQuote(section.text, selected, refuse) };
	}
	async cite(reference: unknown, selection: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const selected = quotationSchema.parse(selection);
		const packet = await this.load(reference, who, "read", signal);
		const citation = this.locate(packet, selected);
		const applicability = packet.applicabilityIndex.get(provisionKey(citation));
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), citation, applicability }, signal);
	}
	/** Draft from a complete proposal, such as the one that a reviewer sees. */
	async draft(reference: unknown, proposal: unknown, revision: string, who: SourcePrincipal, signal?: AbortSignal) {
		return this.drafted(await this.load(reference, who, "export", signal), proposal, revision, signal);
	}
	/** Draft from what the employee wrote. */
	async compose(reference: unknown, written: unknown, revision: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const { title, issues } = legalDraftSchema.parse(written);
		const workRevision = exactRefSchema.shape.revision.parse(revision);
		const packet = await this.load(reference, who, "export", signal);
		const proposal = {
			version: "0.1.0",
			title: title ?? `Legal memo for ${packet.matter.matterRef.id}`,
			issues: issues.map((item, index) => this.issue(packet, item, index + 1, workRevision)),
		};
		const { coverage } = buildLegalMemo(packet.matter, packet.corpus, packet.scopePolicy, proposal);
		const unwritten = this.unwritten(packet, coverage);
		if (unwritten.length)
			throw new LegalServiceError(
				"memo_not_complete",
				`The memo is not complete, and every document for this is there: ${unwritten.join("; ")}. Write all entries again, with these`,
			);
		return this.drafted(packet, proposal, workRevision, signal);
	}
	/** One entry of a memo with exact names. Each mistake is refused with what is right, because a code alone ended the work. */
	private issue(packet: Packet, item: WrittenIssue, number: number, revision: string) {
		const where = `issue ${number}: `;
		const { questions } = packet.matter;
		const question = questions.find(({ questionRef }) => questionRef.id === item.questionId);
		if (!question)
			throw new LegalServiceError(
				"wrong_question_name",
				`${where}there is no question "${item.questionId}". These are the questions: ${inWords(questions.map(({ questionRef }) => questionRef.id))}`,
			);
		const citations = item.citations.map((citation, index) =>
			this.locate(packet, citation, `issue ${number}, citation ${index + 1}: `),
		);
		if (["requirement", "exception"].includes(item.kind))
			for (const citation of citations)
				if (packet.applicabilityIndex.get(provisionKey(citation))!.reasons.length)
					throw new LegalServiceError(
						"section_does_not_apply",
						`${where}section ${citation.sectionId} of ${citation.documentRef.id} does not apply, so it supports no ${item.kind}. Quote a section that applies, or write a question`,
					);
		if (item.kind === "conflict" && new Set(citations.map(provisionKey)).size < 2)
			throw new LegalServiceError(
				"conflict_needs_both_sides",
				`${where}a conflict needs a quote from each side. Write the same statement again, with a quote from the other section`,
			);
		return {
			issueRef: { id: `issue.${number}`, revision },
			questionRef: question.questionRef,
			kind: item.kind,
			statement: item.statement,
			citations,
		};
	}
	/** What the employee can still write, because the document is there. A model took it for the operator's part. */
	private unwritten({ corpus, scopePolicy }: Packet, coverage: ReturnType<typeof buildLegalMemo>["coverage"]) {
		const isThere = (ref: LegalReference, sectionId?: string) =>
			corpus.documents.some(
				({ documentRef, sections }) =>
					sameRef(documentRef, ref) && (!sectionId || sections.some((section) => section.sectionId === sectionId)),
			);
		const open = coverage.missingQuestionRefs.map(({ id }) => id);
		const conflicts = scopePolicy.conflicts.filter(
			({ conflictRef, provisions }) =>
				coverage.missingConflictRefs.some((ref) => sameRef(ref, conflictRef)) &&
				provisions.every(({ documentRef, sectionId }) => isThere(documentRef, sectionId)),
		);
		const quotes = coverage.missingSources
			.filter(
				({ questionRef: { id } }) => !open.includes(id) && !conflicts.some(({ questionRef }) => questionRef.id === id),
			)
			.map(({ questionRef, documentRefs }) => ({
				id: questionRef.id,
				from: documentRefs.filter((ref) => isThere(ref)).map((ref) => ref.id),
			}))
			.filter(({ from }) => from.length);
		return [
			...(open.length ? [`there is no entry for the questions ${inWords(open)}`] : []),
			...quotes.map(({ id, from }) => `question ${id} also needs a quote from ${from.join(" and ")}`),
			...conflicts.map(
				({ questionRef, provisions }) =>
					`question ${questionRef.id} needs one entry of the kind conflict, with a quote from ${provisions.map(({ documentRef, sectionId }) => `section ${sectionId} of ${documentRef.id}`).join(" and ")}`,
			),
		];
	}
	private drafted(packet: Packet, proposal: unknown, revision: string, signal?: AbortSignal) {
		const legal = buildLegalMemo(packet.matter, packet.corpus, packet.scopePolicy, proposal);
		const evidenceIds = packet.snapshots.map((s) => s.source.evidence.id);
		const assumptionId = `assumption.legal.${workIdentity(packet.config.task)}`;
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
		const work = draftedWork({
			subject: "legal",
			task: packet.config.task,
			revision,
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
		});
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), work, legal }, signal);
	}
}
