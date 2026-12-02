/** Conditional reconciliation of supplied investment diligence; never capital or transaction authority. */
import { createHash } from "node:crypto";
import { validateContract } from "@shaleyeah/contracts";
import { reviewJson } from "@shaleyeah/sdk";
import { z } from "zod";

const id = z
	.string()
	.min(1)
	.max(128)
	.regex(/^[A-Za-z0-9_.:/-]+$/);
const text = z.string().min(1).max(8192);
const decimal = z.string().regex(/^-?(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$/);
const amount = z.string().regex(/^(0|[1-9][0-9]{0,11})\.[0-9]{2}$/);
const currency = z.string().regex(/^[A-Z]{3}$/);
const date = z.iso.date().refine((v) => {
	try {
		return new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
	} catch {
		return false;
	}
});
export const investmentRefSchema = z.object({ id, revision: id }).strict();
type Ref = z.infer<typeof investmentRefSchema>;
const artifact = investmentRefSchema.extend({ uri: text }).strict();
const scope = z.object({ customerId: id, assetId: id, taskId: id, employeeId: id }).strict();
const basis = { evidenceRef: investmentRefSchema, sectionId: id };
const refs = z.array(investmentRefSchema).max(128);
const metricBasis = { metricId: id, unit: id, period: id, basisId: id };
export const investmentPlanSchema = z
	.object({
		version: z.literal("0.1.0"),
		planRef: investmentRefSchema,
		projectRef: investmentRefSchema,
		asOfDate: date,
		requiredEvidenceRefs: refs.min(1),
		requiredSpecialists: z
			.array(
				z
					.object({
						roleId: id,
						scope,
						taskRevision: id,
						workRef: artifact,
						requestRef: investmentRefSchema,
						decisionRef: investmentRefSchema,
					})
					.strict(),
			)
			.min(1)
			.max(32),
		requiredCostIds: z.array(id).min(1).max(64),
		questions: z
			.array(z.object({ id, prompt: text, requiredEvidenceRefs: refs.min(1) }).strict())
			.min(1)
			.max(32),
	})
	.strict();
export const investmentCorpusSchema = z
	.object({
		version: z.literal("0.1.0"),
		corpusRef: investmentRefSchema,
		projectRef: investmentRefSchema,
		planRef: investmentRefSchema,
		documents: z
			.array(
				z
					.object({
						evidenceRef: investmentRefSchema,
						projectRef: investmentRefSchema,
						planRef: investmentRefSchema,
						asOfDate: date,
						sourceStatus: z.enum(["operator-attested", "unverified"]),
						kind: z.enum(["case", "specialists", "mandate", "portfolio"]),
						sections: z
							.array(z.object({ sectionId: id, text }).strict())
							.min(1)
							.max(128),
					})
					.strict(),
			)
			.max(128),
		specialists: z
			.array(
				z
					.object({
						roleId: id,
						work: z.unknown(),
						request: z.unknown(),
						decision: z.unknown(),
						limits: text,
						dissent: z.array(text).max(64),
						...basis,
					})
					.strict(),
			)
			.max(32),
		metrics: z.array(z.object({ ...metricBasis, value: decimal.nullable(), ...basis }).strict()).max(64),
		costs: z.array(z.object({ costId: id, amount: amount.nullable(), currency, ...basis }).strict()).max(64),
		portfolio: z
			.object({
				portfolioRef: investmentRefSchema,
				currency,
				asOfDate: date,
				basisId: id,
				assets: z.array(z.object({ assetRef: investmentRefSchema, group: id, amount }).strict()).max(256),
				opportunityGroup: id,
				opportunityAmount: amount.nullable(),
				...basis,
			})
			.strict(),
		conflicts: z
			.array(
				z.object({ id, references: refs.min(1), text, status: z.enum(["unresolved", "resolved"]), ...basis }).strict(),
			)
			.max(128),
	})
	.strict();
export const investmentPolicySchema = z
	.object({
		version: z.literal("0.1.0"),
		policyRef: investmentRefSchema,
		planRef: investmentRefSchema,
		projectRef: investmentRefSchema,
		maxSourceAgeDays: z.number().int().min(1).max(3660),
		reviewAuthorities: z
			.array(
				z
					.object({
						roleId: id,
						reviewerIds: z.array(id).min(1).max(32),
						policyRef: z.object({ id, version: id }).strict(),
						expiresOn: date,
						revoked: z.boolean(),
						workSha256: z.string().regex(/^[a-f0-9]{64}$/),
						requestSha256: z.string().regex(/^[a-f0-9]{64}$/),
						decisionSha256: z.string().regex(/^[a-f0-9]{64}$/),
					})
					.strict(),
			)
			.max(32),
		mandate: z
			.object({
				currency,
				spendCeiling: amount.nullable(),
				funding: amount.nullable(),
				bidFloor: amount.nullable(),
				bidPriceCeiling: amount.nullable(),
				metrics: z
					.array(z.object({ ...metricBasis, minimum: decimal.nullable(), maximum: decimal.nullable() }).strict())
					.min(1)
					.max(64),
				portfolioBasisId: id,
				maxGroupConcentrationPercent: decimal.nullable(),
				...basis,
			})
			.strict()
			.nullable(),
	})
	.strict();
export class InvestmentPacketError extends Error {
	constructor(public readonly code: string) {
		super(`Investment packet blocked: ${code}`);
	}
}
function deny(code: string): never {
	throw new InvestmentPacketError(code);
}
const equal = (a: unknown, b: unknown) => reviewJson(a) === reviewJson(b);
const sameRef = (a: Ref, b: Ref) => a.id === b.id && a.revision === b.revision;
const hash = (v: unknown) => createHash("sha256").update(reviewJson(v)).digest("hex");
const day = (v: string) => Date.parse(`${v}T00:00:00Z`);
const SCALE = 1_000_000n;
function number(v: string) {
	const negative = v.startsWith("-"),
		[whole, fraction = ""] = (negative ? v.slice(1) : v).split(".");
	return (negative ? -1n : 1n) * (BigInt(whole) * SCALE + BigInt(fraction.padEnd(6, "0")));
}
function ratio(n: bigint, d: bigint) {
	let a = n < 0n ? -n : n,
		b = d;
	while (b) [a, b] = [b, a % b];
	return `${n / a}/${d / a}`;
}
const cents = (v: string) => BigInt(v.replace(".", ""));
function money(v: bigint) {
	const absolute = v < 0n ? -v : v;
	return `${v < 0n ? "-" : ""}${absolute / 100n}.${(absolute % 100n).toString().padStart(2, "0")}`;
}
export function parseInvestmentInputs(plan: unknown, corpus: unknown, policy: unknown) {
	try {
		return {
			plan: investmentPlanSchema.parse(plan),
			corpus: investmentCorpusSchema.parse(corpus),
			policy: investmentPolicySchema.parse(policy),
		};
	} catch {
		return deny("invalid_inputs");
	}
}

export function reconcileInvestment(planInput: unknown, corpusInput: unknown, policyInput: unknown) {
	const { plan, corpus, policy } = parseInvestmentInputs(planInput, corpusInput, policyInput);
	const exceptions: { code: string; ref: string | null }[] = [],
		seen = new Set<string>();
	function gap(code: string, ref: string | null = null) {
		const key = reviewJson([code, ref]);
		if (!seen.has(key)) {
			seen.add(key);
			exceptions.push({ code, ref });
		}
	}
	function unique(values: string[], code: string) {
		if (new Set(values).size !== values.length) gap(code);
	}
	function fresh(asOf: string, ref: string) {
		const age = day(plan.asOfDate) - day(asOf);
		if (age < 0) gap("future_source", ref);
		else if (age > policy.maxSourceAgeDays * 86400000) gap("stale_source", ref);
	}
	function validBasis(value: { evidenceRef: Ref; sectionId: string }) {
		const matches = corpus.documents.filter((d) => sameRef(d.evidenceRef, value.evidenceRef)),
			d = matches[0];
		if (matches.length !== 1 || !d.sections.some((s) => s.sectionId === value.sectionId))
			return gap("missing_evidence", value.evidenceRef.id);
		if (!sameRef(d.projectRef, plan.projectRef) || !sameRef(d.planRef, plan.planRef))
			gap("source_scope_mismatch", d.evidenceRef.id);
		if (d.sourceStatus !== "operator-attested") gap("unverified_evidence", d.evidenceRef.id);
		fresh(d.asOfDate, d.evidenceRef.id);
	}
	if (!sameRef(corpus.projectRef, plan.projectRef) || !sameRef(policy.projectRef, plan.projectRef))
		gap("project_revision_mismatch");
	if (!sameRef(corpus.planRef, plan.planRef) || !sameRef(policy.planRef, plan.planRef)) gap("plan_revision_mismatch");
	for (const [values, code] of [
		[plan.questions.map((r) => r.id), "duplicate_question"],
		[plan.requiredSpecialists.map((r) => r.roleId), "duplicate_specialist"],
		[corpus.specialists.map((r) => r.roleId), "duplicate_specialist"],
		[policy.reviewAuthorities.map((r) => r.roleId), "duplicate_authority"],
		[corpus.documents.map((r) => r.evidenceRef.id), "duplicate_evidence"],
		[corpus.metrics.map((r) => r.metricId), "duplicate_metric"],
		[corpus.costs.map((r) => r.costId), "duplicate_cost"],
		[plan.requiredCostIds, "duplicate_cost"],
		[corpus.conflicts.map((r) => r.id), "duplicate_conflict"],
		[corpus.portfolio.assets.map((r) => r.assetRef.id), "duplicate_asset"],
	] as const)
		unique(values, code);
	for (const d of corpus.documents) {
		unique(
			d.sections.map((s) => s.sectionId),
			"duplicate_section",
		);
		validBasis({ evidenceRef: d.evidenceRef, sectionId: d.sections[0].sectionId });
	}
	for (const ref of plan.requiredEvidenceRefs)
		if (!corpus.documents.some((d) => sameRef(d.evidenceRef, ref))) gap("missing_evidence", ref.id);
	for (const q of plan.questions)
		for (const ref of q.requiredEvidenceRefs)
			if (!plan.requiredEvidenceRefs.some((r) => sameRef(r, ref))) gap("question_revision_mismatch", q.id);
	for (const conflict of corpus.conflicts) {
		validBasis(conflict);
		if (conflict.status === "unresolved") gap("unresolved_conflict", conflict.id);
		if (conflict.references.some((r) => !plan.requiredSpecialists.some((s) => sameRef(s.workRef, r))))
			gap("conflict_revision_mismatch", conflict.id);
	}
	const specialistReviews = plan.requiredSpecialists.map((wanted) => {
		const matches = corpus.specialists.filter((s) => s.roleId === wanted.roleId),
			s = matches[0];
		const authorities = policy.reviewAuthorities.filter((a) => a.roleId === wanted.roleId),
			a = authorities[0];
		let reviewStatus: "approved-private-diligence" | "unavailable" = "unavailable",
			workReviewStatus: string | null = null;
		if (matches.length !== 1) gap("missing_specialist", wanted.roleId);
		else {
			validBasis(s);
			try {
				const w = validateContract(s.work),
					r = validateContract(s.request),
					d = validateContract(s.decision);
				if (w.kind !== "work-product" || r.kind !== "review-request" || d.kind !== "review-decision")
					throw new Error("invalid_upstream_record");
				workReviewStatus = w.review.status;
				for (const evidence of w.evidence) fresh(new Date(evidence.asOf).toISOString().slice(0, 10), wanted.roleId);
				if (s.limits !== w.uncertainty) gap("upstream_integrity_mismatch", wanted.roleId);
				if (![w.scope, r.scope, d.scope].every((v) => equal(v, wanted.scope)))
					gap("upstream_scope_mismatch", wanted.roleId);
				if (
					wanted.scope.assetId !== plan.requiredSpecialists[0].scope.assetId ||
					wanted.scope.customerId !== plan.requiredSpecialists[0].scope.customerId
				)
					gap("upstream_scope_mismatch", wanted.roleId);
				if (
					![w.taskRevision, r.taskRevision, d.taskRevision].every((v) => v === wanted.taskRevision) ||
					!equal(w.artifact, wanted.workRef) ||
					!equal(r.productRef, w.artifact) ||
					!equal(d.productRef, w.artifact) ||
					!sameRef(r, wanted.requestRef) ||
					!sameRef(d, wanted.decisionRef) ||
					!sameRef(d.requestRef, r)
				)
					gap("upstream_revision_mismatch", wanted.roleId);
				if (
					w.blockers.length ||
					!["ready_for_review", "final"].includes(w.status) ||
					d.decision !== "approve" ||
					["rejected", "changes_requested", "pending"].includes(w.review.status) ||
					(w.review.status === "approved" && !w.review.decisionRefs.some((ref) => sameRef(ref, d)))
				)
					gap("upstream_review_required", wanted.roleId);
				if (
					authorities.length !== 1 ||
					a.revoked ||
					day(a.expiresOn) < day(plan.asOfDate) ||
					!a.reviewerIds.includes(d.reviewer.principalId) ||
					!equal(a.policyRef, r.reviewerPolicy) ||
					!equal(a.policyRef, d.reviewer.authorityPolicy)
				)
					gap("upstream_authority_denied", wanted.roleId);
				if (a && (hash(w) !== a.workSha256 || hash(r) !== a.requestSha256 || hash(d) !== a.decisionSha256))
					gap("upstream_integrity_mismatch", wanted.roleId);
				if (
					Date.parse(d.decidedAt) < Date.parse(r.createdAt) ||
					day(new Date(d.decidedAt).toISOString().slice(0, 10)) > day(plan.asOfDate)
				)
					gap("upstream_review_required", wanted.roleId);
				if (!exceptions.some((e) => e.ref === wanted.roleId)) reviewStatus = "approved-private-diligence";
			} catch {
				gap("upstream_review_required", wanted.roleId);
			}
		}
		return {
			roleId: wanted.roleId,
			scope: wanted.scope,
			taskRevision: wanted.taskRevision,
			workRef: wanted.workRef,
			requestRef: wanted.requestRef,
			decisionRef: wanted.decisionRef,
			workReviewStatus,
			reviewStatus,
			limits: s?.limits ?? null,
			dissent: s?.dissent ?? [],
		};
	});
	for (const s of corpus.specialists)
		if (!plan.requiredSpecialists.some((w) => w.roleId === s.roleId)) gap("undeclared_specialist", s.roleId);
	const mandate = policy.mandate;
	if (!mandate) gap("missing_mandate");
	else validBasis(mandate);
	const mandateChecks = (mandate?.metrics ?? []).map((wanted) => {
		const matches = corpus.metrics.filter((m) => m.metricId === wanted.metricId),
			m = matches[0];
		if (m) validBasis(m);
		let result: "within" | "outside" | "unknown" = "unknown";
		if (matches.length !== 1 || m.value === null) gap("missing_metric", wanted.metricId);
		else if (m.unit !== wanted.unit) gap("metric_unit_mismatch", wanted.metricId);
		else if (m.period !== wanted.period) gap("metric_period_mismatch", wanted.metricId);
		else if (m.basisId !== wanted.basisId) gap("metric_basis_mismatch", wanted.metricId);
		else if (
			(wanted.minimum === null && wanted.maximum === null) ||
			(wanted.minimum !== null && wanted.maximum !== null && number(wanted.minimum) > number(wanted.maximum))
		)
			gap("missing_mandate", wanted.metricId);
		else
			result =
				(wanted.minimum !== null && number(m.value) < number(wanted.minimum)) ||
				(wanted.maximum !== null && number(m.value) > number(wanted.maximum))
					? "outside"
					: "within";
		return { ...wanted, suppliedValue: m?.value ?? null, result };
	});
	unique(
		(mandate?.metrics ?? []).map((m) => m.metricId),
		"duplicate_metric",
	);
	for (const m of corpus.metrics) {
		validBasis(m);
		if (!mandate?.metrics.some((wanted) => wanted.metricId === m.metricId)) gap("undeclared_metric", m.metricId);
	}
	for (const key of plan.requiredCostIds) if (!corpus.costs.some((c) => c.costId === key)) gap("missing_cost", key);
	let costValid = true;
	for (const c of corpus.costs) {
		validBasis(c);
		if (c.amount === null) {
			gap("missing_cost", c.costId);
			costValid = false;
		}
		if (c.currency !== mandate?.currency) {
			gap("currency_mismatch", c.costId);
			costValid = false;
		}
		if (!plan.requiredCostIds.includes(c.costId)) {
			gap("undeclared_cost", c.costId);
			costValid = false;
		}
	}
	const priceRow = corpus.costs.filter((c) => c.costId === "price");
	if (priceRow.length !== 1 || priceRow[0].amount === null) {
		gap("missing_cost", "price");
		costValid = false;
	}
	if (plan.requiredCostIds.some((key) => !corpus.costs.some((c) => c.costId === key))) costValid = false;
	const total = costValid ? corpus.costs.reduce((n, c) => n + cents(c.amount!), 0n) : null;
	const price = costValid ? cents(priceRow[0].amount!) : null,
		nonPrice = total !== null && price !== null ? total - price : null;
	let effective: bigint | null = null,
		priceStatus: "within-declared-limits" | "outside-declared-limits" | "unknown" = "unknown";
	if (
		mandate &&
		[mandate.spendCeiling, mandate.funding, mandate.bidFloor, mandate.bidPriceCeiling].every((v) => v !== null) &&
		nonPrice !== null &&
		price !== null
	) {
		effective = [
			cents(mandate.bidPriceCeiling!),
			cents(mandate.spendCeiling!) - nonPrice,
			cents(mandate.funding!) - nonPrice,
		].reduce((a, b) => (a < b ? a : b));
		priceStatus =
			price >= cents(mandate.bidFloor!) && price <= effective ? "within-declared-limits" : "outside-declared-limits";
	} else gap("missing_mandate", "bid-limits");
	const bid = {
		currency: mandate?.currency ?? null,
		price: price === null ? null : money(price),
		totalSpend: total === null ? null : money(total),
		nonPriceCosts: nonPrice === null ? null : money(nonPrice),
		spendCeiling: mandate?.spendCeiling ?? null,
		funding: mandate?.funding ?? null,
		bidFloor: mandate?.bidFloor ?? null,
		bidPriceCeiling: mandate?.bidPriceCeiling ?? null,
		effectiveBidCeiling: effective === null ? null : money(effective),
		priceStatus,
	};
	const p = corpus.portfolio;
	validBasis(p);
	fresh(p.asOfDate, p.portfolioRef.id);
	if (p.currency !== mandate?.currency) gap("currency_mismatch", p.portfolioRef.id);
	if (p.basisId !== mandate?.portfolioBasisId) gap("portfolio_basis_mismatch", p.portfolioRef.id);
	if (p.assets.some((a) => a.assetRef.id === plan.projectRef.id))
		gap("portfolio_duplicate_opportunity", p.portfolioRef.id);
	const before = p.assets.reduce((n, a) => n + cents(a.amount), 0n),
		group = p.assets.filter((a) => a.group === p.opportunityGroup).reduce((n, a) => n + cents(a.amount), 0n);
	const after = p.opportunityAmount !== null ? before + cents(p.opportunityAmount) : null;
	const groupAfter = p.opportunityAmount !== null ? group + cents(p.opportunityAmount) : null;
	if (before === 0n || after === null || after === 0n) gap("portfolio_denominator", p.portfolioRef.id);
	const limit = mandate?.maxGroupConcentrationPercent ?? null;
	let concentrationStatus: "within" | "outside" | "unknown" = "unknown";
	if (limit === null || number(limit) < 0n || number(limit) > 100n * SCALE) gap("missing_mandate", "concentration");
	else if (after !== null && after > 0n && groupAfter !== null)
		concentrationStatus = groupAfter * 100n * SCALE > after * number(limit) ? "outside" : "within";
	const portfolio = {
		portfolioRef: p.portfolioRef,
		currency: p.currency,
		asOfDate: p.asOfDate,
		basisId: p.basisId,
		group: p.opportunityGroup,
		totalBefore: money(before),
		totalAfter: after === null ? null : money(after),
		groupBefore: money(group),
		groupAfter: groupAfter === null ? null : money(groupAfter),
		beforeFraction: before > 0n ? ratio(group, before) : null,
		afterFraction: after !== null && after > 0n && groupAfter !== null ? ratio(groupAfter, after) : null,
		maxGroupConcentrationPercent: limit,
		concentrationStatus,
	};
	return {
		version: "0.1.0" as const,
		planRef: plan.planRef,
		projectRef: plan.projectRef,
		policyRef: policy.policyRef,
		status: exceptions.length ? ("needs-input" as const) : ("ready-for-review" as const),
		comparisonBasis: "supplied-operator-scenario-only" as const,
		mandateAssessment: exceptions.length
			? "defer"
			: mandateChecks.some((m) => m.result === "outside") ||
					priceStatus === "outside-declared-limits" ||
					concentrationStatus === "outside"
				? "outside-declared-mandate"
				: "within-declared-mandate",
		specialistReviews,
		mandateChecks,
		bid,
		portfolio,
		conflicts: corpus.conflicts,
		exceptions,
		investmentApproval: false,
		capitalApproval: false,
		bindingBid: false,
		transactionApproval: false,
		professionalAcceptance: false,
		publicationAllowed: false,
		memoryPromotionAllowed: false,
	};
}

export const investmentCitationSchema = z
	.object({
		evidenceRef: investmentRefSchema,
		sectionId: id,
		startByte: z.number().int().nonnegative(),
		endByte: z.number().int().positive(),
		quote: text,
		sha256: z.string().regex(/^[a-f0-9]{64}$/),
	})
	.strict();
const observationSchema = z
	.object({
		observationRef: investmentRefSchema,
		questionId: id,
		kind: z.literal("source_reported"),
		statement: text,
		citations: z.array(investmentCitationSchema).min(1).max(1),
	})
	.strict();
export const investmentProposalSchema = z
	.object({ version: z.literal("0.1.0"), summary: text, observations: z.array(observationSchema).max(128) })
	.strict();
export type InvestmentPlan = z.infer<typeof investmentPlanSchema>;
export type InvestmentCorpus = z.infer<typeof investmentCorpusSchema>;
export type InvestmentPolicy = z.infer<typeof investmentPolicySchema>;
export type InvestmentProposal = z.infer<typeof investmentProposalSchema>;
export function validateInvestmentCitation(corpusInput: unknown, citationInput: unknown) {
	try {
		const corpus = investmentCorpusSchema.parse(corpusInput),
			citation = investmentCitationSchema.parse(citationInput);
		const docs = corpus.documents.filter((d) => sameRef(d.evidenceRef, citation.evidenceRef));
		if (docs.length !== 1) return false;
		const sections = docs[0].sections.filter((s) => s.sectionId === citation.sectionId);
		if (sections.length !== 1) return false;
		const bytes = Buffer.from(sections[0].text),
			quote = Buffer.from(citation.quote);
		return (
			bytes.toString("utf8") === sections[0].text &&
			quote.toString("utf8") === citation.quote &&
			citation.startByte < citation.endByte &&
			citation.endByte <= bytes.byteLength &&
			citation.endByte - citation.startByte === quote.byteLength &&
			bytes.subarray(citation.startByte, citation.endByte).equals(quote) &&
			createHash("sha256").update(quote).digest("hex") === citation.sha256
		);
	} catch {
		return false;
	}
}
export function buildInvestmentPacket(
	planInput: unknown,
	corpusInput: unknown,
	policyInput: unknown,
	proposalInput: unknown,
) {
	const { plan, corpus, policy } = parseInvestmentInputs(planInput, corpusInput, policyInput);
	let proposal: InvestmentProposal;
	try {
		proposal = investmentProposalSchema.parse(proposalInput);
	} catch {
		return deny("invalid_proposal");
	}
	const seen = new Set<string>();
	for (const observation of proposal.observations) {
		if (seen.has(observation.observationRef.id)) deny("duplicate_observation");
		seen.add(observation.observationRef.id);
		const question = plan.questions.find((q) => q.id === observation.questionId);
		if (
			!question ||
			observation.citations.some((c) => !question.requiredEvidenceRefs.some((ref) => sameRef(ref, c.evidenceRef)))
		)
			deny("question_revision_mismatch");
		for (const citation of observation.citations)
			if (!validateInvestmentCitation(corpus, citation)) deny("invalid_citation");
		if (observation.statement !== observation.citations[0].quote) deny("source_statement_mismatch");
	}
	for (const q of plan.questions)
		for (const ref of q.requiredEvidenceRefs)
			if (
				!proposal.observations.some(
					(o) => o.questionId === q.id && o.citations.some((c) => sameRef(c.evidenceRef, ref)),
				)
			)
				deny("missing_observation");
	return {
		...reconcileInvestment(plan, corpus, policy),
		summary: proposal.summary,
		summaryStatus: "unverified" as const,
		observations: proposal.observations,
		coverage: {
			requiredEvidenceRefs: plan.requiredEvidenceRefs,
			availableEvidenceRefs: corpus.documents.map((d) => d.evidenceRef),
		},
	};
}
