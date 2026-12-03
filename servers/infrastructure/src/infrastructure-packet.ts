/** Reconcile supplied planning constraints; no engineering or execution authority. */
import { createHash } from "node:crypto";
import { z } from "zod";

const id = z
	.string()
	.min(1)
	.max(128)
	.regex(/^[A-Za-z0-9_.:/-]+$/);
const text = z.string().min(1).max(8192);
const decimal = z.string().regex(/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$/);
const currency = z.string().regex(/^[A-Z]{3}$/);
const date = z.iso.date().refine((value) => {
	try {
		return new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
	} catch {
		return false;
	}
});
export const infrastructureRefSchema = z.object({ id, revision: id }).strict();
type Ref = z.infer<typeof infrastructureRefSchema>;
const basis = { evidenceRef: infrastructureRefSchema, sectionId: id };
const extent = z
	.tuple([z.number().finite(), z.number().finite(), z.number().finite(), z.number().finite()])
	.refine((row) => row[0] <= row[2] && row[1] <= row[3] && row.every((n) => Math.abs(n) <= 1_000_000_000));
const references = z.array(infrastructureRefSchema).max(128);

export const infrastructurePlanSchema = z
	.object({
		version: z.literal("0.1.0"),
		planRef: infrastructureRefSchema,
		projectRef: infrastructureRefSchema,
		asOfDate: date,
		site: z.object({ crs: id.nullable(), extent: extent.nullable() }).strict(),
		demands: z
			.array(z.object({ demandId: id, stream: id, peak: decimal.nullable(), unit: id.nullable(), ...basis }).strict())
			.max(64),
		requiredEvidenceRefs: references.min(1),
		options: z
			.array(
				z
					.object({
						optionRef: infrastructureRefSchema,
						label: text,
						capacityRefs: references,
						layerRefs: references,
						quoteRefs: references,
						requirementRefs: references,
					})
					.strict(),
			)
			.min(1)
			.max(32),
		questions: z
			.array(z.object({ id, prompt: text, requiredEvidenceRefs: references.min(1) }).strict())
			.min(1)
			.max(32),
	})
	.strict();

export const infrastructureCorpusSchema = z
	.object({
		version: z.literal("0.1.0"),
		corpusRef: infrastructureRefSchema,
		projectRef: infrastructureRefSchema,
		planRef: infrastructureRefSchema,
		documents: z
			.array(
				z
					.object({
						evidenceRef: infrastructureRefSchema,
						projectRef: infrastructureRefSchema,
						planRef: infrastructureRefSchema,
						asOfDate: date,
						sourceStatus: z.enum(["operator-attested", "unverified"]),
						kind: z.enum(["project", "capacity", "layers", "quotes", "requirements"]),
						sections: z
							.array(z.object({ sectionId: id, text }).strict())
							.min(1)
							.max(128),
					})
					.strict(),
			)
			.max(128),
		capacities: z
			.array(
				z
					.object({
						capacityRef: infrastructureRefSchema,
						demandId: id,
						kind: z.enum(["pipeline", "facility"]),
						stream: id,
						unit: id.nullable(),
						rated: decimal.nullable(),
						available: decimal.nullable(),
						availability: z.enum(["operator-attested", "unknown"]),
						...basis,
					})
					.strict(),
			)
			.max(128),
		layers: z
			.array(
				z
					.object({
						layerRef: infrastructureRefSchema,
						kind: id,
						crs: id.nullable(),
						extent: extent.nullable(),
						coverage: z.enum(["declared-for-request", "partial", "unknown", "excluded"]),
						asOfDate: date,
						...basis,
					})
					.strict(),
			)
			.max(128),
		quotes: z
			.array(
				z
					.object({
						quoteRef: infrastructureRefSchema,
						scopeId: id,
						quantity: decimal.nullable(),
						unit: id.nullable(),
						rate: decimal.nullable(),
						rateUnit: id.nullable(),
						currency,
						validThrough: date.nullable(),
						...basis,
					})
					.strict(),
			)
			.max(128),
		requirements: z
			.array(
				z
					.object({
						requirementRef: infrastructureRefSchema,
						kind: id,
						status: z.enum(["review-required", "supplied-condition", "blocked", "unknown"]),
						...basis,
					})
					.strict(),
			)
			.max(128),
		conflicts: z
			.array(
				z
					.object({
						id,
						references: references.min(1),
						text,
						status: z.enum(["unresolved", "resolved"]),
						...basis,
					})
					.strict(),
			)
			.max(128),
	})
	.strict();

export const infrastructurePolicySchema = z
	.object({
		version: z.literal("0.1.0"),
		policyRef: infrastructureRefSchema,
		projectRef: infrastructureRefSchema,
		planRef: infrastructureRefSchema,
		maxSourceAgeDays: z.number().int().min(1).max(3650),
		requiredDemandIds: z.array(id).min(1).max(64),
		requiredLayerKinds: z.array(id).min(1).max(128),
		requiredQuoteRefs: references.min(1),
		requiredRequirementRefs: references.min(1),
		currency,
		budget: z
			.object({ amount: z.string().regex(/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/), currency })
			.strict()
			.nullable(),
		coordinatePolicy: z.literal("same-crs-declared-extent-only"),
		rounding: z.literal("half-up-per-line-to-cent"),
		recordDestination: z.literal("private-infrastructure-packet"),
		professionalAcceptance: z.literal(false),
		memoryPromotionAllowed: z.literal(false),
	})
	.strict();

export type InfrastructurePlan = z.infer<typeof infrastructurePlanSchema>;
export type InfrastructureCorpus = z.infer<typeof infrastructureCorpusSchema>;
export type InfrastructurePolicy = z.infer<typeof infrastructurePolicySchema>;

export class InfrastructurePacketError extends Error {
	constructor(public readonly code: string) {
		super(`Infrastructure packet blocked: ${code}`);
	}
}
function deny(code: string): never {
	throw new InfrastructurePacketError(code);
}
const key = (ref: Ref) => JSON.stringify([ref.id, ref.revision]);
const sameRef = (a: Ref, b: Ref) => key(a) === key(b);
const day = (value: string) => Date.parse(`${value}T00:00:00Z`);
const SCALE = 1_000_000n;
function scaled(value: string) {
	const [whole, fraction = ""] = value.split(".");
	return BigInt(whole) * SCALE + BigInt(fraction.padEnd(6, "0"));
}
function exact(value: bigint) {
	let a = value < 0n ? -value : value,
		b = SCALE;
	while (b) [a, b] = [b, a % b];
	return `${value / a}/${SCALE / a}`;
}
function money(cents: bigint) {
	return `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`;
}

export function parseInfrastructureInputs(plan: unknown, corpus: unknown, policy: unknown) {
	try {
		return {
			plan: infrastructurePlanSchema.parse(plan),
			corpus: infrastructureCorpusSchema.parse(corpus),
			policy: infrastructurePolicySchema.parse(policy),
		};
	} catch {
		return deny("invalid_inputs");
	}
}

/** Exact values remain conditional on the supplied scenario and source coverage. */
export function reconcileInfrastructure(planInput: unknown, corpusInput: unknown, policyInput: unknown) {
	const { plan, corpus, policy } = parseInfrastructureInputs(planInput, corpusInput, policyInput);
	const exceptions: { code: string; ref: string | null }[] = [];
	const seen = new Set<string>();
	function gap(code: string, reference: string | null = null) {
		const token = JSON.stringify([code, reference]);
		if (!seen.has(token)) {
			seen.add(token);
			exceptions.push({ code, ref: reference });
		}
	}
	function unique(values: string[], code: string) {
		if (new Set(values).size !== values.length) gap(code);
	}
	function fresh(asOf: string, reference: string) {
		const age = day(plan.asOfDate) - day(asOf);
		if (age < 0) {
			gap("future_source", reference);
			return false;
		}
		if (age > policy.maxSourceAgeDays * 86_400_000) {
			gap("stale_source", reference);
			return false;
		}
		return true;
	}
	function validBasis(value: { evidenceRef: Ref; sectionId: string }) {
		const found = corpus.documents.filter((d) => sameRef(d.evidenceRef, value.evidenceRef));
		if (found.length !== 1 || !found[0].sections.some((s) => s.sectionId === value.sectionId)) {
			gap("missing_evidence", value.evidenceRef.id);
			return false;
		}
		const doc = found[0];
		let valid = true;
		if (!sameRef(doc.projectRef, plan.projectRef) || !sameRef(doc.planRef, plan.planRef)) {
			gap("source_scope_mismatch", doc.evidenceRef.id);
			valid = false;
		}
		if (doc.sourceStatus !== "operator-attested") {
			gap("unverified_evidence", doc.evidenceRef.id);
			valid = false;
		}
		return fresh(doc.asOfDate, doc.evidenceRef.id) && valid;
	}
	if (!sameRef(corpus.projectRef, plan.projectRef) || !sameRef(policy.projectRef, plan.projectRef))
		gap("project_revision_mismatch");
	if (!sameRef(corpus.planRef, plan.planRef) || !sameRef(policy.planRef, plan.planRef)) gap("plan_revision_mismatch");
	unique(
		plan.options.map((r) => r.optionRef.id),
		"duplicate_option",
	);
	unique(
		plan.demands.map((r) => r.demandId),
		"duplicate_demand",
	);
	unique(
		plan.questions.map((r) => r.id),
		"duplicate_question",
	);
	unique(
		corpus.documents.map((r) => r.evidenceRef.id),
		"duplicate_evidence",
	);
	unique(
		corpus.capacities.map((r) => r.capacityRef.id),
		"duplicate_capacity",
	);
	unique(
		corpus.layers.map((r) => r.layerRef.id),
		"duplicate_layer",
	);
	unique(
		corpus.quotes.map((r) => r.quoteRef.id),
		"duplicate_quote",
	);
	unique(
		corpus.requirements.map((r) => r.requirementRef.id),
		"duplicate_requirement",
	);
	unique(
		corpus.conflicts.map((r) => r.id),
		"duplicate_conflict",
	);
	unique(policy.requiredDemandIds, "duplicate_policy_requirement");
	unique(policy.requiredLayerKinds, "duplicate_policy_requirement");
	for (const doc of corpus.documents) {
		unique(
			doc.sections.map((r) => r.sectionId),
			"duplicate_section",
		);
		validBasis({ evidenceRef: doc.evidenceRef, sectionId: doc.sections[0].sectionId });
	}
	for (const reference of plan.requiredEvidenceRefs) {
		const doc = corpus.documents.find((d) => sameRef(d.evidenceRef, reference));
		if (!doc) gap("missing_evidence", reference.id);
	}
	for (const wanted of policy.requiredDemandIds)
		if (!plan.demands.some((d) => d.demandId === wanted)) gap("missing_demand", wanted);
	for (const demand of plan.demands) {
		validBasis(demand);
		if (demand.peak === null) gap("missing_peak_demand", demand.demandId);
	}
	if (plan.site.crs === null) gap("unknown_crs");
	if (plan.site.extent === null) gap("unknown_extent");
	if (policy.budget === null) gap("missing_budget");
	else if (policy.budget.currency !== policy.currency) gap("cost_unit_mismatch", "budget");
	const allRefs = [
		...corpus.capacities.map((r) => r.capacityRef),
		...corpus.layers.map((r) => r.layerRef),
		...corpus.quotes.map((r) => r.quoteRef),
		...corpus.requirements.map((r) => r.requirementRef),
	];
	for (const conflict of corpus.conflicts) {
		validBasis(conflict);
		if (conflict.references.some((r) => !allRefs.some((actual) => sameRef(actual, r))))
			gap("conflict_revision_mismatch", conflict.id);
		if (conflict.status === "unresolved") gap("unresolved_conflict", conflict.id);
	}

	const options = plan.options.map((option) => {
		for (const [refs, code] of [
			[option.capacityRefs, "duplicate_capacity"],
			[option.layerRefs, "duplicate_layer"],
			[option.quoteRefs, "duplicate_quote"],
			[option.requirementRefs, "duplicate_requirement"],
		] as const)
			unique(
				refs.map((r) => r.id),
				code,
			);
		const capacities = option.capacityRefs.map((reference) => {
			const matches = corpus.capacities.filter((r) => sameRef(r.capacityRef, reference));
			const source = matches.length === 1 ? matches[0] : undefined;
			const demand = source ? plan.demands.find((d) => d.demandId === source.demandId) : undefined;
			const row = {
				capacityRef: reference,
				demandId: source?.demandId ?? null,
				kind: source?.kind ?? null,
				stream: source?.stream ?? null,
				unit: source?.unit ?? null,
				ratedExact: source?.rated != null ? exact(scaled(source.rated)) : null,
				availableExact: null as string | null,
				demandExact: null as string | null,
				headroomExact: null as string | null,
				status: "unknown" as "unknown" | "capacity-sufficient" | "capacity-shortfall",
			};
			if (!source) {
				gap("missing_capacity", reference.id);
				return row;
			}
			let valid = validBasis(source);
			if (!demand) {
				gap("missing_demand", source.demandId);
				return row;
			}
			valid = validBasis(demand) && valid;
			if (demand.peak === null) {
				gap("missing_peak_demand", demand.demandId);
				valid = false;
			}
			if (source.stream !== demand.stream || source.unit === null || source.unit !== demand.unit) {
				gap("capacity_unit_mismatch", reference.id);
				valid = false;
			}
			if (source.availability !== "operator-attested" || source.available === null) {
				gap("unknown_available_capacity", reference.id);
				valid = false;
			}
			if (!valid || source.available === null || demand.peak === null) return row;
			const available = scaled(source.available),
				peak = scaled(demand.peak);
			if (source.rated !== null && available > scaled(source.rated)) {
				gap("conflicting_capacity", reference.id);
				return row;
			}
			row.availableExact = exact(available);
			row.demandExact = exact(peak);
			row.headroomExact = exact(available - peak);
			row.status = available >= peak ? "capacity-sufficient" : "capacity-shortfall";
			return row;
		});
		for (const wanted of policy.requiredDemandIds)
			if (!capacities.some((r) => r.demandId === wanted))
				gap("missing_demand_capacity", `${option.optionRef.id}:${wanted}`);
		const layers = option.layerRefs.map((reference) => {
			const matches = corpus.layers.filter((r) => sameRef(r.layerRef, reference));
			const source = matches.length === 1 ? matches[0] : undefined;
			if (!source) {
				gap("missing_layer", reference.id);
				return { layerRef: reference, kind: null, crs: null, extent: null, coverage: "unknown", status: "unknown" };
			}
			let valid = validBasis(source);
			valid = fresh(source.asOfDate, reference.id) && valid;
			if (source.crs === null || plan.site.crs === null) {
				gap("unknown_crs", reference.id);
				valid = false;
			} else if (source.crs !== plan.site.crs) {
				gap("crs_mismatch", reference.id);
				valid = false;
			}
			const area = source.extent,
				site = plan.site.extent;
			if (
				source.coverage !== "declared-for-request" ||
				area === null ||
				site === null ||
				area[0] > site[0] ||
				area[1] > site[1] ||
				area[2] < site[2] ||
				area[3] < site[3]
			) {
				gap("missing_layer_coverage", reference.id);
				valid = false;
			}
			return { ...source, status: valid ? "declared-covered" : "unknown" };
		});
		for (const kind of policy.requiredLayerKinds)
			if (!layers.some((r) => r.kind === kind)) gap("missing_layer_coverage", `${option.optionRef.id}:${kind}`);

		let cents = 0n,
			known = 0,
			complete = true;
		for (const reference of policy.requiredQuoteRefs)
			if (!option.quoteRefs.some((r) => sameRef(r, reference))) {
				gap("missing_quote", reference.id);
				complete = false;
			}
		const quoteKeys = option.quoteRefs.map(key);
		const lines = option.quoteRefs.map((reference) => {
			const matches = corpus.quotes.filter((r) => sameRef(r.quoteRef, reference));
			const source = matches.length === 1 ? matches[0] : undefined;
			const row = {
				quoteRef: reference,
				scopeId: source?.scopeId ?? null,
				currency: source?.currency ?? null,
				amount: null as string | null,
			};
			if (!source) {
				gap("missing_quote", reference.id);
				complete = false;
				return row;
			}
			let valid = validBasis(source);
			if (quoteKeys.filter((k) => k === key(reference)).length !== 1) valid = false;
			if (source.quantity === null) {
				gap("missing_quote_quantity", reference.id);
				valid = false;
			}
			if (source.rate === null) {
				gap("missing_quote_rate", reference.id);
				valid = false;
			}
			if (source.unit === null || source.rateUnit !== source.unit || source.currency !== policy.currency) {
				gap("cost_unit_mismatch", reference.id);
				valid = false;
			}
			if (source.validThrough === null || day(source.validThrough) < day(plan.asOfDate)) {
				gap("expired_quote", reference.id);
				valid = false;
			}
			if (!valid || source.rate === null || source.quantity === null) {
				complete = false;
				return row;
			}
			// Exact decimal products are rounded once per supplied line, before summation.
			const amount = (scaled(source.quantity) * scaled(source.rate) * 100n + (SCALE * SCALE) / 2n) / (SCALE * SCALE);
			cents += amount;
			known++;
			row.amount = money(amount);
			return row;
		});
		const budget =
			policy.budget !== null && policy.budget.currency === policy.currency
				? scaled(policy.budget.amount) / 10_000n
				: null;
		const costs = {
			basis: "supplied-quote-scope-only",
			currency: policy.currency,
			rounding: policy.rounding,
			lines,
			knownSubtotal: known ? money(cents) : null,
			total: complete ? money(cents) : null,
			totalCents: complete ? cents.toString() : null,
			budgetExcess: complete && budget !== null ? money(cents > budget ? cents - budget : 0n) : null,
			withinBudget: complete && budget !== null ? cents <= budget : null,
		};
		for (const reference of policy.requiredRequirementRefs)
			if (!option.requirementRefs.some((r) => sameRef(r, reference))) gap("missing_requirement", reference.id);
		const requirements = option.requirementRefs.map((reference) => {
			const matches = corpus.requirements.filter((r) => sameRef(r.requirementRef, reference));
			const source = matches.length === 1 ? matches[0] : undefined;
			if (!source) {
				gap("missing_requirement", reference.id);
				return { requirementRef: reference, kind: null, status: "unknown" };
			}
			if (!validBasis(source) || source.status === "unknown") {
				gap("unknown_requirement", reference.id);
				return { ...source, status: "unknown" };
			}
			return source;
		});
		return {
			optionRef: option.optionRef,
			label: option.label,
			capacities,
			geography: { site: plan.site, layers },
			costs,
			requirements,
		};
	});
	return {
		version: "0.1.0" as const,
		planRef: plan.planRef,
		projectRef: plan.projectRef,
		asOfDate: plan.asOfDate,
		basis: "supplied-operator-scenario" as const,
		spatialBasis: "declared-planning-coverage-only" as const,
		status: exceptions.length ? ("needs-input" as const) : ("ready-for-review" as const),
		reviewStatus: "unreviewed" as const,
		routeApproval: false as const,
		layoutApproval: false as const,
		capitalApproval: false as const,
		operationalApproval: false as const,
		permitApproval: false as const,
		commercialCommitment: false as const,
		professionalAcceptance: false as const,
		memoryPromotionAllowed: false as const,
		options,
		conflicts: corpus.conflicts,
		exceptions,
		coverage: {
			requiredEvidenceRefs: plan.requiredEvidenceRefs,
			availableEvidenceRefs: corpus.documents.map((d) => d.evidenceRef),
		},
	};
}

const citationSchema = z
	.object({
		evidenceRef: infrastructureRefSchema,
		sectionId: id,
		startByte: z.number().int().nonnegative().max(8_000_000),
		endByte: z.number().int().positive().max(8_000_000),
		quote: text,
		sha256: z.string().regex(/^[a-f0-9]{64}$/),
	})
	.strict();

export function validateInfrastructureCitation(corpusInput: unknown, citationInput: unknown) {
	try {
		const corpus = infrastructureCorpusSchema.parse(corpusInput),
			citation = citationSchema.parse(citationInput);
		const docs = corpus.documents.filter((d) => sameRef(d.evidenceRef, citation.evidenceRef));
		const section = docs.length === 1 ? docs[0].sections.find((s) => s.sectionId === citation.sectionId) : undefined;
		if (!section) return deny("invalid_citation");
		const bytes = Buffer.from(section.text, "utf8"),
			quote = Buffer.from(citation.quote, "utf8");
		if (
			citation.endByte <= citation.startByte ||
			citation.endByte > bytes.byteLength ||
			citation.endByte - citation.startByte !== quote.byteLength ||
			!bytes.subarray(citation.startByte, citation.endByte).equals(quote) ||
			quote.toString("utf8") !== citation.quote ||
			createHash("sha256").update(quote).digest("hex") !== citation.sha256
		)
			return deny("invalid_citation");
		return citation;
	} catch {
		return deny("invalid_citation");
	}
}

export const infrastructureProposalSchema = z
	.object({
		version: z.literal("0.1.0"),
		summary: text,
		observations: z
			.array(
				z
					.object({
						observationRef: infrastructureRefSchema,
						questionId: id,
						kind: z.literal("source_reported"),
						statement: text,
						citations: z.array(citationSchema).length(1),
					})
					.strict(),
			)
			.max(128),
	})
	.strict();

export function buildInfrastructurePacket(
	planInput: unknown,
	corpusInput: unknown,
	policyInput: unknown,
	proposalInput: unknown,
) {
	const { plan, corpus, policy } = parseInfrastructureInputs(planInput, corpusInput, policyInput);
	let proposal: z.infer<typeof infrastructureProposalSchema>;
	try {
		proposal = infrastructureProposalSchema.parse(proposalInput);
	} catch {
		return deny("invalid_proposal");
	}
	if (new Set(proposal.observations.map((r) => r.observationRef.id)).size !== proposal.observations.length)
		return deny("invalid_observation");
	const observations = proposal.observations.map((row) => {
		if (!plan.questions.some((q) => q.id === row.questionId)) return deny("invalid_observation");
		const citation = validateInfrastructureCitation(corpus, row.citations[0]);
		if (row.statement !== citation.quote) return deny("invalid_observation");
		return { ...row, citations: [citation] };
	});
	const packet = reconcileInfrastructure(plan, corpus, policy);
	for (const question of plan.questions) {
		for (const reference of question.requiredEvidenceRefs) {
			if (
				!observations.some(
					(row) => row.questionId === question.id && row.citations.some((c) => sameRef(c.evidenceRef, reference)),
				)
			)
				packet.exceptions.push({ code: "missing_question_coverage", ref: question.id });
		}
	}
	return {
		...packet,
		status: packet.exceptions.length ? ("needs-input" as const) : ("ready-for-review" as const),
		summary: proposal.summary,
		summaryStatus: "unverified" as const,
		observations,
	};
}

export type InfrastructureProposal = z.infer<typeof infrastructureProposalSchema>;
