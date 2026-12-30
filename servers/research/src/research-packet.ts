import { createHash } from "node:crypto";
import { evidenceValues, locateQuote, quoteFields, reviewJson } from "@shaleyeah/sdk";
import { z } from "zod";

const { id } = evidenceValues;
/** A name as people write it, such as a publisher or a company. */
const name = z.string().min(1).max(128);
const text = z
	.string()
	.min(1)
	.max(65536)
	.refine((v) => Buffer.from(v).toString("utf8") === v, "invalid UTF-8 text");
const date = z.iso.datetime({ offset: true });
const researchRefSchema = z.object({ id, revision: id }).strict();
const sectionSchema = z.object({ id, text }).strict();
const documentSchema = z
	.object({
		version: z.literal("0.1.0"),
		id,
		revision: id,
		publisher: name,
		sourceClass: z.enum(["operator-export", "public-reference", "internal-reference", "licensed-reference"]),
		sourceUri: z.string().min(1).max(2048),
		publishedAt: date.nullable(),
		dataAsOf: date.nullable(),
		retrievedAt: date,
		sections: z.array(sectionSchema).min(1).max(128),
	})
	.strict();
const disagreementSchema = z
	.object({ id, questionId: id, documentIds: z.array(id).min(2).max(32), text, status: z.literal("unresolved") })
	.strict();
const planSchema = z
	.object({
		version: z.literal("0.1.0"),
		id,
		revision: id,
		queryType: z.enum(["market", "competition"]),
		topic: text,
		region: text,
		timeframe: text,
		asOf: date,
		subjects: z.array(name).max(32),
		questions: z
			.array(z.object({ id, prompt: text, requiredDocumentIds: z.array(id).min(1).max(32) }).strict())
			.min(1)
			.max(32),
		knownDisagreements: z.array(disagreementSchema).max(32),
		optionalDocumentIds: z.array(id).max(32).default([]),
	})
	.strict();
/** One file of documents: the operator's own, or one that the import wrote. */
export const researchCorpusSchema = z
	.object({ version: z.literal("0.1.0"), documents: z.array(documentSchema).max(32) })
	.strict();
export type ResearchCorpus = z.infer<typeof researchCorpusSchema>;
const policySchema = z
	.object({
		version: z.literal("0.1.0"),
		id,
		revision: id,
		maxPublicationAgeDays: z.number().int().min(0).max(36500),
		unknownPublication: z.literal("visible-gap"),
		deduplication: z.literal("exact-normalized-section-sha256"),
		interpretation: z.literal("unverified-only"),
		sourceIdentity: z.literal("exact-reference-and-revision"),
		recordDestination: z.literal("private-research-packet"),
		publicationAllowed: z.literal(false),
		professionalAcceptance: z.literal(false),
		memoryPromotionAllowed: z.literal(false),
	})
	.strict();
const selectedFields = { documentRef: researchRefSchema, sectionId: id };
const quoteSelectionSchema = z.object({ ...selectedFields, ...quoteFields }).strict();
type QuoteSelection = z.infer<typeof quoteSelectionSchema>;
const citationSchema = quoteSelectionSchema
	.extend({
		startByte: z.number().int().min(0),
		endByte: z.number().int().positive(),
		normalizedTextSha256: z.string().regex(/^[a-f0-9]{64}$/),
	})
	.strict();
const interpretationFields = { text, documentIds: z.array(id).min(1).max(32) };
const proposalSchema = z
	.object({
		version: z.literal("0.1.0"),
		summary: text,
		findings: z
			.array(
				z.object({ id, questionId: id, subject: name.nullable(), statement: text, citation: citationSchema }).strict(),
			)
			.min(1)
			.max(64),
		interpretation: z
			.object({ status: z.literal("unverified"), ...interpretationFields })
			.strict()
			.nullable(),
	})
	.strict();
/** What the employee writes. The server adds the identities, the subject, and the bytes and the hash of every quote. */
export const researchDraftSchema = z
	.object({
		summary: text,
		findings: z
			.array(z.object({ questionId: id, ...selectedFields, ...quoteFields }).strict())
			.min(1)
			.max(64),
		interpretation: z.object(interpretationFields).strict().nullable().default(null),
	})
	.strict();
export class ResearchPacketError extends Error {
	constructor(
		public readonly code: string,
		/** Which finding, question or document is meant. Never words of a source. */
		where = "",
	) {
		super(`Research packet blocked: ${code}${where && ` (${where})`}`);
	}
}
function deny(code: string, where?: string): never {
	throw new ResearchPacketError(code, where);
}
function unique(values: string[]) {
	if (new Set(values).size !== values.length) deny("duplicate_identity");
}
/** The operator's documents, and those of every further file of the task. */
export function joinCorpora(files: readonly unknown[]): ResearchCorpus {
	return { version: "0.1.0", documents: files.flatMap((file) => researchCorpusSchema.parse(file).documents) };
}
export function parseResearchInputs(plan: unknown, corpus: unknown, policy: unknown) {
	const p = planSchema.parse(plan),
		c = researchCorpusSchema.parse(corpus),
		rules = policySchema.parse(policy);
	unique(c.documents.map((d) => d.id));
	unique(p.questions.map((q) => q.id));
	unique(p.knownDisagreements.map((d) => d.id));
	unique(p.subjects);
	unique(p.optionalDocumentIds);
	for (const d of c.documents) unique(d.sections.map((s) => s.id));
	for (const q of p.questions) unique(q.requiredDocumentIds);
	for (const d of p.knownDisagreements) {
		unique(d.documentIds);
		if (!p.questions.some((q) => q.id === d.questionId)) deny("unknown_question");
	}
	return { plan: p, corpus: c, policy: rules };
}
const MOST_NAMED = 24;
/** Which sections there are, for a caller who named another one. A model told people that the document was missing. */
const existing = ({ documents }: ResearchCorpus) =>
	`the sections are ${documents
		.slice(0, MOST_NAMED)
		.map((document) => `${document.id} ${document.revision}: ${document.sections.map((item) => item.id).join(", ")}`)
		.join("; ")}`;

export function findSection(
	corpus: ResearchCorpus,
	selected: Pick<QuoteSelection, "documentRef" | "sectionId">,
	where = "",
) {
	const { id, revision } = selected.documentRef;
	const document = corpus.documents.find((item) => item.id === id && item.revision === revision);
	const section = document?.sections.find((item) => item.id === selected.sectionId);
	if (!document || !section) return deny("evidence_unavailable", [where, existing(corpus)].filter(Boolean).join(", "));
	return { document, section };
}

/** Where the quoted words stand, in UTF-8 bytes, with the hash of the whole section. `where` names the finding. */
export function citeResearch(corpus: ResearchCorpus, selection: unknown, where = "") {
	const { documentRef, sectionId, occurrence, ...words } = quoteSelectionSchema.parse(selection);
	const { section } = findSection(corpus, { documentRef, sectionId }, where);
	const refuse = (code: string) => new ResearchPacketError(code, where);
	const { quote, startByte, endByte } = locateQuote(section.text, { ...words, occurrence }, refuse);
	return {
		documentRef,
		sectionId,
		quote,
		...(occurrence === undefined ? {} : { occurrence }),
		startByte,
		endByte,
		normalizedTextSha256: createHash("sha256").update(section.text).digest("hex"),
	};
}
/** What can be open about the documents themselves. A packet adds `required_source_not_cited`. */
export type SourceGap =
	| "required_source_unavailable"
	| "optional_source_unavailable"
	| "publication_date_unknown"
	| "data_date_unknown"
	| "source_stale"
	| "future_publication"
	| "future_data_date"
	| "invalid_source_date";
export interface Gap<Code extends string> {
	code: Code;
	documentId: string;
	blocking: boolean;
}

function statusOf(gaps: Gap<string>[]): "blocked" | "partial" | "ready-for-review" {
	if (gaps.some(({ blocking }) => blocking)) return "blocked";
	return gaps.length ? "partial" : "ready-for-review";
}

export function inspectResearchSources(plan: unknown, corpus: unknown, policy: unknown) {
	const { plan: p, corpus: c, policy: rules } = parseResearchInputs(plan, corpus, policy);
	const coverageGaps: Gap<SourceGap>[] = [];
	const gap = (code: SourceGap, documentId: string, blocking: boolean) =>
		coverageGaps.push({ code, documentId, blocking });
	const groups = new Map<string, string[]>();
	const required = new Set(p.questions.flatMap((q) => q.requiredDocumentIds));
	for (const ref of required) if (!c.documents.some((d) => d.id === ref)) gap("required_source_unavailable", ref, true);
	for (const ref of p.optionalDocumentIds)
		if (!c.documents.some((d) => d.id === ref)) gap("optional_source_unavailable", ref, false);
	const sourceRecords = c.documents.map((d) => {
		if (d.publishedAt === null) gap("publication_date_unknown", d.id, false);
		const age = d.publishedAt === null ? null : Date.parse(p.asOf) - Date.parse(d.publishedAt);
		if (age !== null && age < 0) gap("future_publication", d.id, required.has(d.id));
		if (age !== null && age > rules.maxPublicationAgeDays * 86400000) gap("source_stale", d.id, required.has(d.id));
		if (
			Date.parse(d.retrievedAt) > Date.parse(p.asOf) ||
			(d.publishedAt !== null && Date.parse(d.publishedAt) > Date.parse(d.retrievedAt))
		)
			gap("invalid_source_date", d.id, required.has(d.id));
		if (d.dataAsOf === null) gap("data_date_unknown", d.id, false);
		if (d.dataAsOf !== null && Date.parse(d.dataAsOf) > Date.parse(p.asOf))
			gap("future_data_date", d.id, required.has(d.id));
		const sections = d.sections.map((s) => {
			const hash = createHash("sha256").update(s.text).digest("hex");
			groups.set(hash, [...new Set([...(groups.get(hash) ?? []), d.id])]);
			return { sectionId: s.id, normalizedTextSha256: hash, byteLength: Buffer.byteLength(s.text) };
		});
		return {
			documentRef: { id: d.id, revision: d.revision },
			publisher: d.publisher,
			sourceClass: d.sourceClass,
			sourceUri: d.sourceUri,
			publishedAt: d.publishedAt,
			dataAsOf: d.dataAsOf,
			retrievedAt: d.retrievedAt,
			sections,
		};
	});
	const duplicateGroups = [...groups.values()].filter((g) => g.length > 1);
	return {
		sourceRecords,
		coverageGaps,
		duplicateGroups,
		uniqueSectionHashes: groups.size,
		status: statusOf(coverageGaps),
	};
}
const DAY = 86_400_000;
/** Whole days from publication to the date of the plan, or null if the date is unknown. */
const ageInDays = (asOf: string, publishedAt: string | null) =>
	publishedAt === null ? null : Math.floor((Date.parse(asOf) - Date.parse(publishedAt)) / DAY);
const FIRST_WORDS = 100;
/** The start of a section, up to a whole word, so that a reader sees what it is about. */
export function firstWords(text: string) {
	const line = text.replace(/\s+/g, " ").trim();
	if (line.length <= FIRST_WORDS) return line;
	return `${line
		.slice(0, FIRST_WORDS - 1)
		.replace(/\S*$/, "")
		.trimEnd()}…`;
}
/** What is known about a document before anybody reads it. */
const glimpse = ({ publisher, publishedAt, sections }: ResearchCorpus["documents"][number], asOf: string) => ({
	publisher,
	publishedAt,
	ageInDays: ageInDays(asOf, publishedAt),
	firstWords: firstWords(sections[0].text),
	sectionsToRead: sections.map((section) => section.id),
});
type Inputs = Pick<ReturnType<typeof parseResearchInputs>, "plan" | "corpus">;
/** For each question, the documents that it needs, how old each one is and how it begins. */
export function questionCoverage({ plan, corpus }: Inputs) {
	return plan.questions.map(({ id, prompt, requiredDocumentIds }) => ({
		questionId: id,
		prompt,
		requiredDocuments: requiredDocumentIds.map((documentId) => {
			const document = corpus.documents.find((item) => item.id === documentId);
			return document
				? { documentId, supplied: true, ...glimpse(document, plan.asOf) }
				: { documentId, supplied: false };
		}),
	}));
}
/** Documents that no question of the plan requires, such as published ones. Without them, a reader would take the list of
 * required documents for all that there is. */
export function otherDocuments({ plan, corpus }: Inputs) {
	const required = new Set(plan.questions.flatMap(({ requiredDocumentIds }) => requiredDocumentIds));
	return corpus.documents
		.filter(({ id }) => !required.has(id))
		.map((document) => ({ documentId: document.id, ...glimpse(document, plan.asOf) }));
}

type Plan = z.infer<typeof planSchema>;
type Finding = z.infer<typeof proposalSchema>["findings"][number];
/** Accept a finding only if it is an exact quote of a document that its question may use. */
function checkFinding(plan: Plan, corpus: ResearchCorpus, finding: Finding, where: string) {
	const { questionId, subject, statement, citation } = finding;
	const question = plan.questions.find((item) => item.id === questionId);
	if (!question)
		return deny("question_unknown", `${where}, the questions are ${plan.questions.map((item) => item.id).join(", ")}`);
	const allowed = [...question.requiredDocumentIds, ...plan.optionalDocumentIds];
	if (!allowed.includes(citation.documentRef.id))
		deny("question_evidence_mismatch", `${where}, ${questionId} may use ${allowed.join(", ")}`);
	const { documentRef, sectionId, quote, occurrence } = citation;
	const actual = citeResearch(corpus, { documentRef, sectionId, quote, occurrence }, where);
	if (reviewJson(actual) !== reviewJson(citation)) deny("citation_mismatch", where);
	const namesSubject = subject === null || (plan.subjects.includes(subject) && statement.includes(subject));
	if (statement !== quote || !namesSubject) deny("unsupported_fact", where);
}

export function buildResearchPacket(plan: unknown, corpus: unknown, policy: unknown, proposal: unknown) {
	const { plan: p, corpus: c, policy: rules } = parseResearchInputs(plan, corpus, policy);
	const proposed = proposalSchema.parse(proposal),
		{ status: _status, ...coverage } = inspectResearchSources(p, c, rules),
		coverageGaps: Gap<SourceGap | "required_source_not_cited">[] = coverage.coverageGaps;
	unique(proposed.findings.map((f) => f.id));
	const findings = proposed.findings.map((finding, index) => {
		checkFinding(p, c, finding, `finding ${index + 1}`);
		return { ...finding, status: "source_reported" as const };
	});
	for (const q of p.questions)
		for (const doc of q.requiredDocumentIds) {
			if (!findings.some((f) => f.questionId === q.id && f.citation.documentRef.id === doc))
				coverageGaps.push({ code: "required_source_not_cited", documentId: doc, blocking: true });
		}
	if (proposed.interpretation) {
		const { documentIds } = proposed.interpretation;
		unique(documentIds);
		const cited = findings.map((f) => f.citation.documentRef.id);
		const uncited = documentIds.filter((id) => !cited.includes(id));
		if (uncited.length) deny("uncited_interpretation", `no finding quotes ${uncited.join(", ")}`);
	}
	const status = statusOf(coverageGaps);
	return {
		version: "0.1.0",
		planRef: { id: p.id, revision: p.revision },
		policyRef: { id: rules.id, revision: rules.revision },
		queryType: p.queryType,
		topic: p.topic,
		region: p.region,
		timeframe: p.timeframe,
		asOf: p.asOf,
		summary: proposed.summary,
		summaryStatus: "unverified" as const,
		findings,
		interpretation: proposed.interpretation,
		...coverage,
		status,
		disagreements: p.knownDisagreements,
		confidence: null,
		strategy: null,
		threatLevel: null,
		reviewStatus: "unreviewed" as const,
		professionalAcceptance: false as const,
		memoryPromotionAllowed: false as const,
		publicationAllowed: false as const,
	};
}
