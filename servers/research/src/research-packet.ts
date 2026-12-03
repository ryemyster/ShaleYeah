import { createHash } from "node:crypto";
import { z } from "zod";

const id = z.string().min(1).max(128);
const text = z
	.string()
	.min(1)
	.max(65536)
	.refine((v) => Buffer.from(v).toString("utf8") === v, "invalid UTF-8 text");
const date = z.iso.datetime({ offset: true });
export const researchRefSchema = z.object({ id, revision: id }).strict();
const sectionSchema = z.object({ id, text }).strict();
const documentSchema = z
	.object({
		version: z.literal("0.1.0"),
		id,
		revision: id,
		publisher: id,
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
		subjects: z.array(id).max(32),
		questions: z
			.array(z.object({ id, prompt: text, requiredDocumentIds: z.array(id).min(1).max(32) }).strict())
			.min(1)
			.max(32),
		knownDisagreements: z.array(disagreementSchema).max(32),
		optionalDocumentIds: z.array(id).max(32).default([]),
	})
	.strict();
const corpusSchema = z.object({ version: z.literal("0.1.0"), documents: z.array(documentSchema).max(32) }).strict();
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
export const researchSelectionSchema = z.object({ documentRef: researchRefSchema, sectionId: id }).strict();
const quoteSelectionSchema = researchSelectionSchema
	.extend({ quote: text, occurrence: z.number().int().min(0).max(4096).optional() })
	.strict();
export const researchCitationSchema = quoteSelectionSchema
	.extend({
		startByte: z.number().int().min(0),
		endByte: z.number().int().positive(),
		normalizedTextSha256: z.string().regex(/^[a-f0-9]{64}$/),
	})
	.strict();
export const researchProposalSchema = z
	.object({
		version: z.literal("0.1.0"),
		summary: text,
		findings: z
			.array(
				z
					.object({ id, questionId: id, subject: id.nullable(), statement: text, citation: researchCitationSchema })
					.strict(),
			)
			.min(1)
			.max(64),
		interpretation: z
			.object({ status: z.literal("unverified"), text, documentIds: z.array(id).min(1).max(32) })
			.strict()
			.nullable(),
	})
	.strict();
export class ResearchPacketError extends Error {
	constructor(public readonly code: string) {
		super(`Research packet blocked: ${code}`);
	}
}
function deny(code: string): never {
	throw new ResearchPacketError(code);
}
function unique(values: string[]) {
	if (new Set(values).size !== values.length) deny("duplicate_identity");
}
export function parseResearchInputs(plan: unknown, corpus: unknown, policy: unknown) {
	const p = planSchema.parse(plan),
		c = corpusSchema.parse(corpus),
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
export function citeResearch(corpus: unknown, selection: unknown) {
	const c = corpusSchema.parse(corpus),
		s = quoteSelectionSchema.parse(selection);
	const doc = c.documents.find((d) => d.id === s.documentRef.id && d.revision === s.documentRef.revision);
	const section = doc?.sections.find((v) => v.id === s.sectionId);
	if (!section) return deny("evidence_unavailable");
	const bytes = Buffer.from(section.text),
		quote = Buffer.from(s.quote);
	let start = bytes.indexOf(quote);
	if (start < 0) deny("quote_unavailable");
	if (s.occurrence === undefined && bytes.indexOf(quote, start + 1) >= 0) deny("ambiguous_quote");
	for (let n = 0; n < (s.occurrence ?? 0); n++) {
		start = bytes.indexOf(quote, start + 1);
		if (start < 0) deny("quote_unavailable");
	}
	return {
		documentRef: s.documentRef,
		sectionId: s.sectionId,
		quote: s.quote,
		...(s.occurrence === undefined ? {} : { occurrence: s.occurrence }),
		startByte: start,
		endByte: start + quote.byteLength,
		normalizedTextSha256: createHash("sha256").update(bytes).digest("hex"),
	};
}
export function inspectResearchSources(plan: unknown, corpus: unknown, policy: unknown) {
	const { plan: p, corpus: c, policy: rules } = parseResearchInputs(plan, corpus, policy);
	const coverageGaps: { code: string; documentId: string; blocking: boolean }[] = [];
	const gap = (code: string, documentId: string, blocking: boolean) =>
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
		status: coverageGaps.some((g) => g.blocking) ? "blocked" : coverageGaps.length ? "partial" : "ready-for-review",
	};
}
export function buildResearchPacket(plan: unknown, corpus: unknown, policy: unknown, proposal: unknown) {
	const { plan: p, corpus: c, policy: rules } = parseResearchInputs(plan, corpus, policy);
	const proposed = researchProposalSchema.parse(proposal),
		coverage = inspectResearchSources(p, c, rules);
	unique(proposed.findings.map((f) => f.id));
	const findings = proposed.findings.map((f) => {
		const question = p.questions.find((q) => q.id === f.questionId);
		if (
			!question ||
			(!question.requiredDocumentIds.includes(f.citation.documentRef.id) &&
				!p.optionalDocumentIds.includes(f.citation.documentRef.id))
		)
			deny("question_evidence_mismatch");
		const actual = citeResearch(c, {
			documentRef: f.citation.documentRef,
			sectionId: f.citation.sectionId,
			quote: f.citation.quote,
			...(f.citation.occurrence === undefined ? {} : { occurrence: f.citation.occurrence }),
		});
		if (
			JSON.stringify(actual) !==
			JSON.stringify({
				documentRef: f.citation.documentRef,
				sectionId: f.citation.sectionId,
				quote: f.citation.quote,
				...(f.citation.occurrence === undefined ? {} : { occurrence: f.citation.occurrence }),
				startByte: f.citation.startByte,
				endByte: f.citation.endByte,
				normalizedTextSha256: f.citation.normalizedTextSha256,
			})
		)
			deny("citation_mismatch");
		if (
			f.statement !== f.citation.quote ||
			(f.subject !== null && (!p.subjects.includes(f.subject) || !f.statement.includes(f.subject)))
		)
			deny("unsupported_fact");
		return { ...f, status: "source_reported" as const };
	});
	for (const q of p.questions)
		for (const doc of q.requiredDocumentIds) {
			if (!findings.some((f) => f.questionId === q.id && f.citation.documentRef.id === doc))
				coverage.coverageGaps.push({ code: "required_source_not_cited", documentId: doc, blocking: true });
		}
	if (proposed.interpretation) {
		unique(proposed.interpretation.documentIds);
		if (proposed.interpretation.documentIds.some((id) => !findings.some((f) => f.citation.documentRef.id === id)))
			deny("uncited_interpretation");
	}
	const status = coverage.coverageGaps.some((g) => g.blocking)
		? "blocked"
		: coverage.coverageGaps.length
			? "partial"
			: "ready-for-review";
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
