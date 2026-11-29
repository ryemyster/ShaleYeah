/** Bounded supplied-priority planning. Nothing here adopts a plan or authorizes capital/field work. */
import { createHash } from "node:crypto";
import { z } from "zod";

const id = z
	.string()
	.min(1)
	.max(128)
	.regex(/^[A-Za-z0-9_.:/-]+$/);
const text = z.string().min(1).max(8192);
const decimal = z.string().regex(/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$/);
const signedDecimal = z.string().regex(/^-?(0|[1-9][0-9]{0,11})(\.[0-9]{1,6})?$/);
const date = z.iso.date().refine((s) => new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s);
const currency = z.string().regex(/^[A-Z]{3}$/);
export const developmentRefSchema = z.object({ id, revision: id }).strict();
type Ref = z.infer<typeof developmentRefSchema>;
const basis = { evidenceRef: developmentRefSchema, sectionId: id };
const demand = z.object({ resourceId: id, quantity: z.number().int().positive().max(1_000_000) }).strict();
export const developmentPlanSchema = z
	.object({
		version: z.literal("0.1.0"),
		planRef: developmentRefSchema,
		projectRef: developmentRefSchema,
		asOfDate: date,
		inventoryRef: developmentRefSchema,
		forecastRef: developmentRefSchema,
		costRef: developmentRefSchema,
		wellCount: z.number().int().nonnegative().max(1_000_000),
		calendar: z.object({ anchorDate: date, unit: id.nullable() }).strict(),
		horizonDays: decimal,
		budget: z.object({ amount: decimal, currency }).strict().nullable(),
		basis: z.object(basis).strict(),
		requiredEvidenceRefs: z.array(developmentRefSchema).min(1).max(128),
		phases: z
			.array(z.object({ phaseId: id, label: text }).strict())
			.min(1)
			.max(64),
		activities: z
			.array(
				z
					.object({
						activityId: id,
						label: text,
						wellRefs: z.array(developmentRefSchema).max(256),
						duration: z.object({ value: decimal, unit: id.nullable() }).strict(),
						predecessorIds: z.array(id).max(64),
						resourceDemands: z.array(demand).max(64),
						phaseId: id,
						completionMilestone: z.boolean(),
						...basis,
					})
					.strict(),
			)
			.min(1)
			.max(64),
		options: z
			.array(
				z
					.object({
						optionRef: developmentRefSchema,
						label: text,
						activityIds: z.array(id).min(1).max(64),
						priorityActivityIds: z.array(id).min(1).max(64),
						resourceSetRef: developmentRefSchema,
						constraintIds: z.array(id).max(128),
					})
					.strict(),
			)
			.min(1)
			.max(16),
		questions: z
			.array(z.object({ id, prompt: text }).strict())
			.min(1)
			.max(32),
	})
	.strict();
export const developmentCorpusSchema = z
	.object({
		version: z.literal("0.1.0"),
		corpusRef: developmentRefSchema,
		documents: z
			.array(
				z
					.object({
						evidenceRef: developmentRefSchema,
						projectRef: developmentRefSchema,
						planRef: developmentRefSchema,
						asOfDate: date,
						sourceStatus: z.enum(["operator-attested", "unverified"]),
						kind: z.enum(["inventory", "forecast", "schedule", "quote", "constraint", "actuals", "policy"]),
						sections: z
							.array(z.object({ sectionId: id, text }).strict())
							.min(1)
							.max(128),
					})
					.strict(),
			)
			.min(1)
			.max(128),
		inventory: z
			.object({
				inventoryRef: developmentRefSchema,
				projectRef: developmentRefSchema,
				asOfDate: date,
				reviewStatus: z.enum(["operator-reviewed", "unreviewed"]),
				wellRefs: z.array(developmentRefSchema).max(256),
				...basis,
			})
			.strict(),
		forecast: z
			.object({
				forecastRef: developmentRefSchema,
				inventoryRef: developmentRefSchema,
				projectRef: developmentRefSchema,
				asOfDate: date,
				reviewStatus: z.enum(["operator-reviewed", "unreviewed"]),
				wellRefs: z.array(developmentRefSchema).max(256),
				reportedReserves: z
					.object({ value: decimal, unit: id, classification: z.literal("operator-scenario-only") })
					.strict()
					.nullable(),
				...basis,
			})
			.strict(),
		costRef: developmentRefSchema,
		resourceSets: z
			.array(
				z
					.object({
						resourceSetRef: developmentRefSchema,
						resources: z
							.array(
								z
									.object({
										resourceId: id,
										unit: z.literal("count"),
										windows: z
											.array(
												z
													.object({
														startDay: decimal,
														endDay: decimal,
														capacity: z.number().int().nonnegative().max(1_000_000),
													})
													.strict(),
											)
											.max(256),
									})
									.strict(),
							)
							.max(64),
						bookings: z
							.array(
								z
									.object({
										resourceId: id,
										startDay: decimal,
										endDay: decimal,
										quantity: z.number().int().positive().max(1_000_000),
									})
									.strict(),
							)
							.max(256),
						...basis,
					})
					.strict(),
			)
			.max(32),
		rates: z
			.array(
				z
					.object({
						rateId: id,
						activityId: id.nullable(),
						basisKind: z.enum(["activity-day", "resource-day", "project-day", "fixed"]),
						resourceId: id.nullable(),
						rate: decimal,
						perUnit: id,
						currency,
						fixedQuantity: decimal.nullable(),
						...basis,
					})
					.strict(),
			)
			.max(256),
		constraints: z
			.array(
				z
					.object({
						constraintId: id,
						kind: z.enum(["permit", "infrastructure", "general"]),
						state: z.enum(["operator-reported-ready", "blocked", "unknown"]),
						activityIds: z.array(id).max(64),
						notBeforeDay: decimal.nullable(),
						notAfterDay: decimal.nullable(),
						...basis,
					})
					.strict(),
			)
			.max(128),
		progress: z
			.object({
				asOfDate: date,
				activities: z
					.array(
						z
							.object({
								activityId: id,
								asOfDate: date,
								reportedPercent: decimal,
								actualStartDay: signedDecimal.nullable(),
								actualFinishDay: signedDecimal.nullable(),
								reportedCost: decimal.nullable(),
								currency,
								...basis,
							})
							.strict(),
					)
					.max(64),
				metrics: z.array(z.object({ metricId: id, asOfDate: date, value: text, unit: id, ...basis }).strict()).max(128),
			})
			.strict(),
	})
	.strict();
export const developmentPolicySchema = z
	.object({
		version: z.literal("0.1.0"),
		policyRef: developmentRefSchema,
		projectRef: developmentRefSchema,
		planRef: developmentRefSchema,
		currency,
		costRounding: z.literal("half-up-cents"),
		generationPolicy: z.literal("operator-priority-earliest-feasible"),
		requirements: z
			.array(
				z
					.object({
						optionRef: developmentRefSchema,
						requiredActivityIds: z.array(id).min(1).max(64),
						requiredWellRefs: z.array(developmentRefSchema).max(256),
						requiredRateIds: z.array(id).min(1).max(256),
						requiredPhaseIds: z.array(id).min(1).max(64),
						requiredConstraintIds: z.array(id).max(128),
					})
					.strict(),
			)
			.min(1)
			.max(16),
		requiredActualActivityIds: z.array(id).max(64),
		reportedMetricIds: z.array(id).max(128),
		requiredReportedMetricIds: z.array(id).max(128),
		declaredConflicts: z
			.array(
				z
					.object({
						conflictRef: developmentRefSchema,
						evidenceRefs: z.array(developmentRefSchema).min(1).max(128),
						statement: text,
					})
					.strict(),
			)
			.max(64),
	})
	.strict();
export type DevelopmentPlan = z.infer<typeof developmentPlanSchema>;
export type DevelopmentCorpus = z.infer<typeof developmentCorpusSchema>;
export type DevelopmentPolicy = z.infer<typeof developmentPolicySchema>;
type Inputs = { plan: DevelopmentPlan; corpus: DevelopmentCorpus; policy: DevelopmentPolicy };
type Activity = DevelopmentPlan["activities"][number];
type Option = DevelopmentPlan["options"][number];
type ResourceSet = DevelopmentCorpus["resourceSets"][number];
type Issue = { code: string; evidenceRefs: Ref[] };
export class DevelopmentPacketError extends Error {
	constructor(public readonly code: string) {
		super(`Development work blocked: ${code}`);
	}
}
function deny(code: string): never {
	throw new DevelopmentPacketError(code);
}
const key = (r: Ref) => `${r.id}@${r.revision}`;
const same = (a: Ref, b: Ref) => key(a) === key(b);
const unique = (values: string[]) => new Set(values).size === values.length;
const equalSet = (a: string[], b: string[]) => a.length === b.length && a.every((v) => b.includes(v));

class Q {
	readonly n: bigint;
	readonly d: bigint;
	constructor(n: bigint, d = 1n) {
		if (d <= 0n) throw new DevelopmentPacketError("invalid_arithmetic");
		let a = n < 0n ? -n : n,
			b = d;
		while (b) [a, b] = [b, a % b];
		this.n = n / a;
		this.d = d / a;
	}
	static from(value: string) {
		const negative = value.startsWith("-");
		const [whole, fraction = ""] = (negative ? value.slice(1) : value).split(".");
		return new Q(BigInt(whole + fraction) * (negative ? -1n : 1n), 10n ** BigInt(fraction.length));
	}
	static fromExact(value: string) {
		const [numerator, denominator] = value.split("/");
		return new Q(BigInt(numerator), BigInt(denominator));
	}
	add(v: Q) {
		return new Q(this.n * v.d + v.n * this.d, this.d * v.d);
	}
	sub(v: Q) {
		return new Q(this.n * v.d - v.n * this.d, this.d * v.d);
	}
	mul(v: Q) {
		return new Q(this.n * v.n, this.d * v.d);
	}
	compare(v: Q) {
		const n = this.n * v.d - v.n * this.d;
		return n < 0n ? -1 : n > 0n ? 1 : 0;
	}
	exact() {
		return `${this.n}/${this.d}`;
	}
}
const zero = new Q(0n);
const max = (a: Q, b: Q) => (a.compare(b) >= 0 ? a : b);
const min = (a: Q, b: Q) => (a.compare(b) <= 0 ? a : b);
const cents = (v: Q) => (v.n * 200n + v.d) / (2n * v.d);
const money = (v: bigint) => `${v / 100n}.${String(v % 100n).padStart(2, "0")}`;
const asOfDay = (p: DevelopmentPlan) =>
	new Q(BigInt(Date.parse(`${p.asOfDate}T00:00:00Z`) - Date.parse(`${p.calendar.anchorDate}T00:00:00Z`)), 86_400_000n);

export function parseDevelopmentInputs(plan: unknown, corpus: unknown, policy: unknown): Inputs {
	try {
		return {
			plan: developmentPlanSchema.parse(structuredClone(plan)),
			corpus: developmentCorpusSchema.parse(structuredClone(corpus)),
			policy: developmentPolicySchema.parse(structuredClone(policy)),
		};
	} catch {
		return deny("invalid_inputs");
	}
}

export const DEVELOPMENT_PLANNING_LIMITS = {
	calendarBoundaries: 512,
	optionActivitySlots: 256,
	workUnits: 250000,
} as const;
class PlanningWork {
	private remaining: number = DEVELOPMENT_PLANNING_LIMITS.workUnits;
	constructor(input: Inputs) {
		const boundaries = input.corpus.resourceSets.reduce(
			(n, s) => n + s.bookings.length * 2 + s.resources.reduce((v, r) => v + r.windows.length * 2, 0),
			0,
		);
		const slots = input.plan.options.reduce((n, o) => n + o.activityIds.length, 0);
		if (
			boundaries > DEVELOPMENT_PLANNING_LIMITS.calendarBoundaries ||
			slots > DEVELOPMENT_PLANNING_LIMITS.optionActivitySlots
		)
			deny("planning_limit");
	}
	take(units: number) {
		this.remaining -= units;
		if (this.remaining < 0) deny("planning_limit");
	}
}

function network(activities: Activity[]) {
	const end = new Map<string, Q>(),
		paths = new Map<string, string[]>();
	const remaining = [...activities];
	while (remaining.length) {
		const index = remaining.findIndex((a) => a.predecessorIds.every((p) => end.has(p)));
		if (index < 0) return null;
		const [a] = remaining.splice(index, 1);
		let start = zero,
			path: string[] = [];
		for (const p of a.predecessorIds)
			if (end.get(p)!.compare(start) >= 0) {
				start = end.get(p)!;
				path = paths.get(p)!;
			}
		end.set(a.activityId, start.add(Q.from(a.duration.value)));
		paths.set(a.activityId, [...path, a.activityId]);
	}
	let finish = zero,
		criticalPath: string[] = [];
	for (const a of activities)
		if (end.get(a.activityId)!.compare(finish) >= 0) {
			finish = end.get(a.activityId)!;
			criticalPath = paths.get(a.activityId)!;
		}
	return { finish, criticalPath };
}

function inputIssues({ plan: p, corpus: c, policy }: Inputs) {
	const issues: Issue[] = [];
	const issue = (code: string, refs: Ref[] = []) => issues.push({ code, evidenceRefs: refs });
	if (
		[policy.projectRef, c.inventory.projectRef, c.forecast.projectRef, ...c.documents.map((d) => d.projectRef)].some(
			(r) => !same(r, p.projectRef),
		) ||
		!same(policy.planRef, p.planRef) ||
		c.documents.some((d) => !same(d.planRef, p.planRef))
	)
		issue("project_mismatch");
	if (
		!same(p.inventoryRef, c.inventory.inventoryRef) ||
		!same(p.inventoryRef, c.forecast.inventoryRef) ||
		!same(p.forecastRef, c.forecast.forecastRef) ||
		!same(p.costRef, c.costRef)
	)
		issue("upstream_revision_mismatch");
	if (
		c.inventory.reviewStatus !== "operator-reviewed" ||
		c.forecast.reviewStatus !== "operator-reviewed" ||
		c.documents.some((d) => d.sourceStatus !== "operator-attested")
	)
		issue("unverified_evidence");
	if ([c.inventory.asOfDate, c.forecast.asOfDate, ...c.documents.map((d) => d.asOfDate)].some((d) => d > p.asOfDate))
		issue("future_evidence");
	if (
		!unique(c.documents.map((d) => key(d.evidenceRef))) ||
		c.documents.some((d) => !unique(d.sections.map((s) => s.sectionId)))
	)
		issue("duplicate_evidence");
	if (
		!unique(p.requiredEvidenceRefs.map(key)) ||
		p.requiredEvidenceRefs.some((r) => !c.documents.some((d) => same(d.evidenceRef, r)))
	)
		issue("missing_required_evidence");
	const bases = [
		p.basis,
		...p.activities,
		c.inventory,
		c.forecast,
		...c.resourceSets,
		...c.rates,
		...c.constraints,
		...c.progress.activities,
		...c.progress.metrics,
	];
	if (
		bases.some(
			(b) =>
				!c.documents.some(
					(d) => same(d.evidenceRef, b.evidenceRef) && d.sections.some((s) => s.sectionId === b.sectionId),
				),
		)
	)
		issue("missing_evidence");
	if (
		!unique(c.inventory.wellRefs.map(key)) ||
		p.wellCount !== c.inventory.wellRefs.length ||
		policy.requirements.some((r) => r.requiredWellRefs.some((w) => !c.inventory.wellRefs.some((v) => same(v, w))))
	)
		issue("inventory_coverage");
	if (!unique(c.forecast.wellRefs.map(key)) || !equalSet(c.inventory.wellRefs.map(key), c.forecast.wellRefs.map(key)))
		issue("forecast_coverage");
	if (!p.budget) issue("missing_budget");
	if ((p.budget && p.budget.currency !== policy.currency) || c.rates.some((r) => r.currency !== policy.currency))
		issue("currency_mismatch");
	if (p.calendar.unit !== "elapsed-day" || p.activities.some((a) => a.duration.unit !== "elapsed-day"))
		issue("unsupported_time_unit");
	if (
		!unique(p.activities.map((a) => a.activityId)) ||
		!unique(p.phases.map((a) => a.phaseId)) ||
		!unique(p.questions.map((q) => q.id))
	)
		issue("duplicate_activity_phase_or_question");
	if (
		p.activities.some(
			(a) => !unique(a.predecessorIds) || a.predecessorIds.some((v) => !p.activities.some((b) => b.activityId === v)),
		)
	)
		issue("unknown_predecessor");
	else if (!network(p.activities)) issue("dependency_cycle");
	if (p.activities.some((a) => !p.phases.some((v) => v.phaseId === a.phaseId))) issue("phase_coverage");
	if (
		p.activities.some(
			(a) =>
				!unique(a.resourceDemands.map((v) => v.resourceId)) ||
				a.wellRefs.some((w) => !c.inventory.wellRefs.some((v) => same(w, v))),
		)
	)
		issue("activity_inventory_or_demand");
	if (
		!unique(p.options.map((o) => key(o.optionRef))) ||
		!unique(policy.requirements.map((o) => key(o.optionRef))) ||
		!equalSet(
			p.options.map((o) => key(o.optionRef)),
			policy.requirements.map((o) => key(o.optionRef)),
		)
	)
		issue("policy_coverage");
	if (!unique(c.resourceSets.map((s) => key(s.resourceSetRef)))) issue("duplicate_resource_set");
	if (!unique(c.rates.map((r) => r.rateId))) issue("duplicate_rate");
	if (!unique(c.constraints.map((r) => r.constraintId))) issue("duplicate_constraint");
	for (const option of p.options) {
		const required = policy.requirements.find((r) => same(r.optionRef, option.optionRef));
		if (!required) continue;
		if (
			!unique(option.activityIds) ||
			!equalSet(option.activityIds, required.requiredActivityIds) ||
			option.activityIds.some((v) => !p.activities.some((a) => a.activityId === v)) ||
			p.activities
				.filter((a) => option.activityIds.includes(a.activityId))
				.some((a) => a.predecessorIds.some((v) => !option.activityIds.includes(v)))
		)
			issue("activity_coverage");
		if (!unique(option.priorityActivityIds) || !equalSet(option.priorityActivityIds, option.activityIds))
			issue("invalid_priority");
		const activities = p.activities.filter((a) => option.activityIds.includes(a.activityId));
		if (required.requiredWellRefs.some((w) => !activities.some((a) => a.wellRefs.some((v) => same(v, w)))))
			issue("inventory_coverage");
		if (
			!unique(required.requiredPhaseIds) ||
			!equalSet([...new Set(activities.map((a) => a.phaseId))], required.requiredPhaseIds)
		)
			issue("phase_coverage");
		if (!unique(required.requiredRateIds) || required.requiredRateIds.some((v) => !c.rates.some((r) => r.rateId === v)))
			issue("missing_rate");
		if (
			required.requiredRateIds.some((id) => {
				const rate = c.rates.find((r) => r.rateId === id);
				return rate?.activityId != null && !option.activityIds.includes(rate.activityId);
			})
		)
			issue("rate_scope_mismatch");
		if (
			!unique(option.constraintIds) ||
			!equalSet(option.constraintIds, required.requiredConstraintIds) ||
			option.constraintIds.some((v) => !c.constraints.some((r) => r.constraintId === v))
		)
			issue("missing_constraint");
		for (const constraint of c.constraints.filter((v) => option.constraintIds.includes(v.constraintId))) {
			if (
				constraint.state === "unknown" ||
				(constraint.state === "operator-reported-ready" &&
					(constraint.notBeforeDay === null || constraint.notAfterDay === null))
			)
				issue("unknown_constraint", [constraint.evidenceRef]);
			if (
				(constraint.notBeforeDay !== null &&
					constraint.notAfterDay !== null &&
					Q.from(constraint.notBeforeDay).compare(Q.from(constraint.notAfterDay)) > 0) ||
				constraint.activityIds.some((v) => !p.activities.some((a) => a.activityId === v))
			)
				issue("invalid_constraint", [constraint.evidenceRef]);
		}
		const set = c.resourceSets.find((s) => same(s.resourceSetRef, option.resourceSetRef));
		if (
			!set ||
			activities.some((a) => a.resourceDemands.some((d) => !set.resources.some((r) => r.resourceId === d.resourceId)))
		)
			issue("missing_resource");
	}
	for (const set of c.resourceSets) {
		if (!unique(set.resources.map((r) => r.resourceId))) issue("duplicate_resource");
		for (const resource of set.resources) {
			const windows = [...resource.windows].sort((a, b) => Q.from(a.startDay).compare(Q.from(b.startDay)));
			if (
				windows.some(
					(w, i) =>
						Q.from(w.endDay).compare(Q.from(w.startDay)) <= 0 ||
						(i > 0 && Q.from(w.startDay).compare(Q.from(windows[i - 1].endDay)) < 0),
				)
			)
				issue("invalid_resource_window", [set.evidenceRef]);
		}
		if (
			set.bookings.some(
				(b) =>
					!set.resources.some((r) => r.resourceId === b.resourceId) ||
					Q.from(b.startDay).compare(Q.from(b.endDay)) >= 0,
			)
		)
			issue("invalid_resource_booking", [set.evidenceRef]);
	}
	for (const rate of c.rates) {
		const a = p.activities.find((v) => v.activityId === rate.activityId);
		if (
			(rate.basisKind === "activity-day" && (!a || rate.perUnit !== "elapsed-day")) ||
			(rate.basisKind === "resource-day" &&
				(!a ||
					!rate.resourceId ||
					rate.perUnit !== `${rate.resourceId}-day` ||
					!a.resourceDemands.some((d) => d.resourceId === rate.resourceId))) ||
			(rate.basisKind === "project-day" && (rate.activityId !== null || rate.perUnit !== "elapsed-day")) ||
			(rate.basisKind === "fixed" && (rate.fixedQuantity === null || rate.perUnit !== "item"))
		)
			issue("rate_unit_mismatch", [rate.evidenceRef]);
	}
	if (!unique(c.progress.activities.map((a) => a.activityId))) issue("duplicate_actual");
	if (
		!unique(policy.requiredActualActivityIds) ||
		policy.requiredActualActivityIds.some((v) => !c.progress.activities.some((a) => a.activityId === v))
	)
		issue("missing_required_actual");
	if (
		!unique(c.progress.metrics.map((m) => m.metricId)) ||
		!unique(policy.reportedMetricIds) ||
		!unique(policy.requiredReportedMetricIds) ||
		policy.requiredReportedMetricIds.some(
			(id) => !policy.reportedMetricIds.includes(id) || !c.progress.metrics.some((m) => m.metricId === id),
		)
	)
		issue("missing_or_duplicate_reported_metric");
	const cut = asOfDay(p);
	if (c.progress.asOfDate !== p.asOfDate) issue("actual_date_mismatch");
	for (const a of c.progress.activities) {
		if (!p.activities.some((v) => v.activityId === a.activityId)) issue("unknown_actual_activity");
		if (
			a.asOfDate !== p.asOfDate ||
			(a.actualStartDay !== null && Q.from(a.actualStartDay).compare(cut) > 0) ||
			(a.actualFinishDay !== null &&
				(Q.from(a.actualFinishDay).compare(cut) > 0 ||
					a.actualStartDay === null ||
					Q.from(a.actualFinishDay).compare(Q.from(a.actualStartDay)) < 0))
		)
			issue("actual_date_mismatch", [a.evidenceRef]);
		if (Q.from(a.reportedPercent).compare(new Q(100n)) > 0) issue("invalid_reported_percent", [a.evidenceRef]);
		if (a.actualFinishDay !== null && Q.from(a.reportedPercent).compare(new Q(100n)) !== 0)
			issue("inconsistent_actual_report", [a.evidenceRef]);
		if (a.currency !== policy.currency) issue("actual_currency_mismatch", [a.evidenceRef]);
	}
	for (const m of c.progress.metrics) {
		if (m.asOfDate !== p.asOfDate) issue("actual_date_mismatch", [m.evidenceRef]);
		if (!policy.reportedMetricIds.includes(m.metricId)) issue("unknown_reported_metric", [m.evidenceRef]);
		if (
			["safety-incidents", "quality-rework"].includes(m.metricId) &&
			(!decimal.safeParse(m.value).success || m.unit !== "count" || Q.from(m.value).d !== 1n)
		)
			issue("invalid_reported_metric", [m.evidenceRef]);
	}
	for (const conflict of policy.declaredConflicts) issue("declared_conflict", conflict.evidenceRefs);
	return [...new Map(issues.map((v) => [`${v.code}:${v.evidenceRefs.map(key).join(",")}`, v])).values()];
}

type Assignment = { activity: Activity; start: Q; finish: Q };
type Scheduled = {
	activityId: string;
	phaseId: string;
	durationDaysExact: string;
	startDayExact: string | null;
	finishDayExact: string | null;
	resourceDemands: Activity["resourceDemands"];
};
function fits(start: Q, finish: Q, activity: Activity, set: ResourceSet, assigned: Assignment[], work: PlanningWork) {
	if (start.compare(finish) === 0) return true;
	for (const demand of activity.resourceDemands) {
		const resource = set.resources.find((r) => r.resourceId === demand.resourceId)!;
		work.take(2 + resource.windows.length * 2 + set.bookings.length * 2 + assigned.length * 2);
		const events = [
			start,
			finish,
			...resource.windows.flatMap((w) => [Q.from(w.startDay), Q.from(w.endDay)]),
			...set.bookings
				.filter((b) => b.resourceId === demand.resourceId)
				.flatMap((b) => [Q.from(b.startDay), Q.from(b.endDay)]),
			...assigned
				.filter((a) => a.activity.resourceDemands.some((d) => d.resourceId === demand.resourceId))
				.flatMap((a) => [a.start, a.finish]),
		];
		const points = [
			...new Map(
				events.filter((e) => e.compare(start) >= 0 && e.compare(finish) <= 0).map((e) => [e.exact(), e]),
			).values(),
		].sort((a, b) => a.compare(b));
		for (let i = 0; i < points.length - 1; i++) {
			work.take(1 + resource.windows.length + set.bookings.length + assigned.length);
			const point = points[i];
			if (point.compare(points[i + 1]) === 0) continue;
			const window = resource.windows.find(
				(w) => Q.from(w.startDay).compare(point) <= 0 && Q.from(w.endDay).compare(point) > 0,
			);
			if (!window) return false;
			let used = demand.quantity;
			for (const b of set.bookings)
				if (
					b.resourceId === demand.resourceId &&
					Q.from(b.startDay).compare(point) <= 0 &&
					Q.from(b.endDay).compare(point) > 0
				)
					used += b.quantity;
			for (const a of assigned)
				if (a.start.compare(point) <= 0 && a.finish.compare(point) > 0)
					for (const d of a.activity.resourceDemands) if (d.resourceId === demand.resourceId) used += d.quantity;
			if (used > window.capacity) return false;
		}
	}
	return true;
}

function schedule(input: Inputs, option: Option, work: PlanningWork) {
	const { plan, corpus } = input;
	const activities = option.activityIds.map((id) => plan.activities.find((a) => a.activityId === id)!);
	const set = corpus.resourceSets.find((s) => same(s.resourceSetRef, option.resourceSetRef))!;
	const assigned: Assignment[] = [],
		rows = new Map<string, Scheduled>(),
		blockers: Issue[] = [];
	const horizon = Q.from(plan.horizonDays);
	while (rows.size < activities.length) {
		work.take(
			1 + set.resources.reduce((n, r) => n + r.windows.length * 2, 0) + set.bookings.length * 2 + assigned.length * 2,
		);
		const id = option.priorityActivityIds.find(
			(v) => !rows.has(v) && activities.find((a) => a.activityId === v)!.predecessorIds.every((p) => rows.has(p)),
		)!;
		const activity = activities.find((a) => a.activityId === id)!;
		let ready = zero,
			latest = horizon,
			blocked = false;
		for (const predecessor of activity.predecessorIds) {
			const a = assigned.find((v) => v.activity.activityId === predecessor);
			if (!a) blocked = true;
			else ready = max(ready, a.finish);
		}
		for (const constraint of corpus.constraints.filter(
			(c) => option.constraintIds.includes(c.constraintId) && c.activityIds.includes(id),
		)) {
			if (constraint.state === "blocked") blocked = true;
			if (constraint.notBeforeDay !== null) ready = max(ready, Q.from(constraint.notBeforeDay));
			if (constraint.notAfterDay !== null) latest = min(latest, Q.from(constraint.notAfterDay));
		}
		const duration = Q.from(activity.duration.value);
		const events = [
			ready,
			...set.resources.flatMap((r) => r.windows.flatMap((w) => [Q.from(w.startDay), Q.from(w.endDay)])),
			...set.bookings.flatMap((b) => [Q.from(b.startDay), Q.from(b.endDay)]),
			...assigned.flatMap((a) => [a.start, a.finish]),
		];
		const candidates = [
			...new Map(
				events.filter((p) => p.compare(ready) >= 0 && p.add(duration).compare(latest) <= 0).map((p) => [p.exact(), p]),
			).values(),
		].sort((a, b) => a.compare(b));
		const start = blocked ? undefined : candidates.find((s) => fits(s, s.add(duration), activity, set, assigned, work));
		if (start) assigned.push({ activity, start, finish: start.add(duration) });
		else
			blockers.push({
				code: blocked ? "constraint_or_predecessor_blocked" : "no_feasible_slot",
				evidenceRefs: [activity.evidenceRef, set.evidenceRef],
			});
		rows.set(id, {
			activityId: id,
			phaseId: activity.phaseId,
			durationDaysExact: duration.exact(),
			startDayExact: start?.exact() ?? null,
			finishDayExact: start ? start.add(duration).exact() : null,
			resourceDemands: structuredClone(activity.resourceDemands),
		});
	}
	const finish = assigned.length === activities.length ? assigned.reduce((a, b) => max(a, b.finish), zero) : null;
	return { activities: activities.map((a) => rows.get(a.activityId)!), assigned, blockers, finish };
}

function quoteCosts(input: Inputs, option: Option, finish: Q | null, valid: boolean) {
	const { plan, corpus, policy } = input;
	const required = valid ? policy.requirements.find((r) => same(r.optionRef, option.optionRef)) : undefined;
	const lines = (required?.requiredRateIds ?? []).map((id) => {
		const r = corpus.rates.find((v) => v.rateId === id);
		if (!r)
			return {
				rateId: id,
				quantityExact: null,
				amountExact: null,
				roundedAmountExact: null,
				roundedCents: null,
				evidenceRefs: [] as Ref[],
			};
		const activity = plan.activities.find((a) => a.activityId === r.activityId);
		let quantity: Q | null = null;
		if (r.basisKind === "project-day") quantity = finish;
		else if (r.basisKind === "fixed" && r.fixedQuantity !== null) quantity = Q.from(r.fixedQuantity);
		else if (activity && option.activityIds.includes(activity.activityId)) {
			quantity = Q.from(activity.duration.value);
			if (r.basisKind === "resource-day")
				quantity = quantity.mul(
					new Q(BigInt(activity.resourceDemands.find((d) => d.resourceId === r.resourceId)!.quantity)),
				);
		}
		const amount = quantity?.mul(Q.from(r.rate)) ?? null;
		const rounded = amount ? cents(amount) : null;
		return {
			rateId: id,
			quantityExact: quantity?.exact() ?? null,
			amountExact: amount?.exact() ?? null,
			roundedAmountExact: rounded === null ? null : new Q(rounded, 100n).exact(),
			roundedCents: rounded?.toString() ?? null,
			evidenceRefs: [r.evidenceRef],
		};
	});
	const complete = !!required && lines.length > 0 && lines.every((r) => r.roundedCents !== null);
	const total = complete ? lines.reduce((n, r) => n + BigInt(r.roundedCents!), 0n) : null;
	const budget = valid && plan.budget ? Q.from(plan.budget.amount) : null;
	const value = total === null ? null : new Q(total, 100n);
	return {
		currency: policy.currency,
		scope: "supplied quoted lines only" as const,
		lines,
		totalExact: value?.exact() ?? null,
		totalCents: total?.toString() ?? null,
		totalFormatted: total === null ? null : `${policy.currency}${money(total)}`,
		budgetExact: budget?.exact() ?? null,
		excessExact: value && budget ? max(zero, value.sub(budget)).exact() : null,
	};
}

type ProgressScenario = { optionRef: Ref; activities: Scheduled[]; costs: ReturnType<typeof quoteCosts> };
function progress(input: Inputs, valid: boolean, scenarios: ProgressScenario[]) {
	const { plan, corpus, policy } = input;
	let subtotal = zero;
	const activities = plan.activities.map((a) => {
		const row = valid ? corpus.progress.activities.find((v) => v.activityId === a.activityId) : undefined;
		if (row?.reportedCost !== null && row?.reportedCost !== undefined)
			subtotal = subtotal.add(Q.from(row.reportedCost));
		return {
			activityId: a.activityId,
			state: row ? ("reported" as const) : ("unreported" as const),
			reportedPercentExact: row ? Q.from(row.reportedPercent).exact() : null,
			actualStartDayExact: row?.actualStartDay == null ? null : Q.from(row.actualStartDay).exact(),
			actualFinishDayExact: row?.actualFinishDay == null ? null : Q.from(row.actualFinishDay).exact(),
			reportedCostExact: row?.reportedCost == null ? null : Q.from(row.reportedCost).exact(),
			evidenceRefs: row ? [row.evidenceRef] : [],
		};
	});
	const metrics = policy.reportedMetricIds.map((id) => {
		const row = valid ? corpus.progress.metrics.find((v) => v.metricId === id) : undefined;
		return {
			metricId: id,
			state: row ? ("reported" as const) : ("unreported" as const),
			valueExact: row && decimal.safeParse(row.value).success ? Q.from(row.value).exact() : null,
			valueText: row && !decimal.safeParse(row.value).success ? row.value : null,
			unit: row?.unit ?? null,
			evidenceRefs: row ? [row.evidenceRef] : [],
			independentlyVerified: false as const,
		};
	});
	const scenarioComparisons = scenarios.map((scenario) => ({
		optionRef: scenario.optionRef,
		basis:
			"Reported dates versus this scenario; completed activity costs versus supplied activity quote lines, excluding project overhead",
		activities: plan.activities
			.filter((a) => scenario.activities.some((v) => v.activityId === a.activityId))
			.map((activity) => {
				const report = valid ? corpus.progress.activities.find((a) => a.activityId === activity.activityId) : undefined;
				const planned = scenario.activities.find((a) => a.activityId === activity.activityId)!;
				const lines = scenario.costs.lines.filter((line) =>
					corpus.rates.some((r) => r.rateId === line.rateId && r.activityId === activity.activityId),
				);
				const quoted =
					lines.length && lines.every((line) => line.roundedAmountExact !== null)
						? lines.reduce((sum, line) => sum.add(Q.fromExact(line.roundedAmountExact!)), zero)
						: null;
				return {
					activityId: activity.activityId,
					startVarianceDaysExact:
						report?.actualStartDay != null && planned.startDayExact !== null
							? Q.from(report.actualStartDay).sub(Q.fromExact(planned.startDayExact)).exact()
							: null,
					finishVarianceDaysExact:
						report?.actualFinishDay != null && planned.finishDayExact !== null
							? Q.from(report.actualFinishDay).sub(Q.fromExact(planned.finishDayExact)).exact()
							: null,
					completedQuotedCostVarianceExact:
						report?.reportedCost != null && Q.from(report.reportedPercent).compare(new Q(100n)) === 0 && quoted
							? Q.from(report.reportedCost).sub(quoted).exact()
							: null,
				};
			}),
	}));
	return {
		asOfDate: plan.asOfDate,
		asOfDayExact: valid ? asOfDay(plan).exact() : null,
		activities,
		metrics,
		knownReportedCostSubtotalExact: valid ? subtotal.exact() : null,
		completeActualCostExact: null,
		costCoverage: "reported activity subtotal; complete project/overhead actuals not established" as const,
		scenarioComparisons,
		budgetVarianceExact: null,
		budgetVarianceBasis:
			"Complete comparable project actuals and a time-phased budget are not established by these reports",
		coverage: {
			requiredActualActivityIds: policy.requiredActualActivityIds,
			reportedActivityIds: activities.filter((a) => a.state === "reported").map((a) => a.activityId),
			unreportedActivityIds: activities.filter((a) => a.state === "unreported").map((a) => a.activityId),
		},
	};
}

function reconcileParsed(input: Inputs) {
	const { plan, policy } = input;
	const work = new PlanningWork(input);
	const exceptions = inputIssues(input);
	const valid = exceptions.length === 0;
	const scenarios = plan.options.map((option) => {
		const activities = plan.activities.filter((a) => option.activityIds.includes(a.activityId));
		const lower = valid ? network(activities) : null;
		const result = valid
			? schedule(input, option, work)
			: { activities: [] as Scheduled[], assigned: [] as Assignment[], finish: null, blockers: [] as Issue[] };
		const costs = quoteCosts(input, option, result.finish, valid);
		if (valid && costs.excessExact !== null && costs.excessExact !== "0/1")
			result.blockers.push({ code: "budget_exceeded", evidenceRefs: [plan.basis.evidenceRef] });
		const phases = plan.phases
			.filter((p) => activities.some((a) => a.phaseId === p.phaseId))
			.map((phase) => {
				const members = activities.filter((a) => a.phaseId === phase.phaseId);
				const assigned = result.assigned.filter((a) => a.activity.phaseId === phase.phaseId);
				const complete = assigned.length === members.length && assigned.length > 0;
				const start = complete ? assigned.reduce((x, a) => min(x, a.start), assigned[0].start) : null;
				const finish = complete ? assigned.reduce((x, a) => max(x, a.finish), zero) : null;
				return {
					phaseId: phase.phaseId,
					label: phase.label,
					activityIds: members.map((a) => a.activityId),
					startDayExact: start?.exact() ?? null,
					finishDayExact: finish?.exact() ?? null,
					spanDaysExact: start && finish ? finish.sub(start).exact() : null,
				};
			});
		return {
			optionRef: option.optionRef,
			label: option.label,
			resourceSetRef: option.resourceSetRef,
			method: policy.generationPolicy,
			optimalityClaim: false as const,
			status: !valid
				? ("needs-input" as const)
				: result.blockers.length
					? ("infeasible" as const)
					: ("feasible" as const),
			precedenceLowerBoundDays: lower?.finish.exact() ?? null,
			precedenceCriticalPathActivityIds: lower?.criticalPath ?? [],
			precedenceBasis: "dependency-only lower bound; resource/release constraints may extend completion" as const,
			activities: result.activities,
			phases,
			milestones: result.activities
				.filter((a) => activities.find((v) => v.activityId === a.activityId)?.completionMilestone)
				.map((a) => ({ activityId: a.activityId, finishDayExact: a.finishDayExact })),
			finishDayExact: result.finish?.exact() ?? null,
			horizonDaysExact: Q.from(plan.horizonDays).exact(),
			costs,
			blockers: result.blockers,
		};
	});
	return {
		version: "0.1.0" as const,
		planRef: plan.planRef,
		projectRef: plan.projectRef,
		asOfDate: plan.asOfDate,
		basis: {
			inventoryRef: plan.inventoryRef,
			forecastRef: plan.forecastRef,
			costRef: plan.costRef,
			calendar: plan.calendar,
		},
		scenarios,
		progress: progress(input, valid, scenarios),
		coverage: { requiredEvidenceRefs: plan.requiredEvidenceRefs },
		exceptions,
		status: valid ? ("ready-for-review" as const) : ("needs-input" as const),
		reviewStatus: "unreviewed" as const,
		operationalApproval: false as const,
		capitalApproval: false as const,
		professionalAcceptance: false as const,
		adoptedPlan: false as const,
	};
}
export function reconcileDevelopment(plan: unknown, corpus: unknown, policy: unknown) {
	return reconcileParsed(parseDevelopmentInputs(plan, corpus, policy));
}

export const developmentCitationSchema = z
	.object({
		evidenceRef: developmentRefSchema,
		sectionId: id,
		startByte: z.number().int().min(0).max(512000),
		endByte: z.number().int().min(1).max(512000),
		quote: text,
		sha256: z.string().regex(/^[a-f0-9]{64}$/),
	})
	.strict();
export const developmentProposalSchema = z
	.object({
		version: z.literal("0.1.0"),
		summary: text,
		observations: z
			.array(
				z
					.object({
						observationRef: developmentRefSchema,
						questionId: id,
						kind: z.enum(["observation", "exception", "question"]),
						statement: text,
						citations: z.array(developmentCitationSchema).max(16),
					})
					.strict(),
			)
			.min(1)
			.max(128),
	})
	.strict();
export type DevelopmentProposal = z.infer<typeof developmentProposalSchema>;
export function validateDevelopmentCitation(corpus: DevelopmentCorpus, input: unknown) {
	let citation: z.infer<typeof developmentCitationSchema>;
	try {
		citation = developmentCitationSchema.parse(structuredClone(input));
	} catch {
		return deny("invalid_citation");
	}
	const docs = corpus.documents.filter((d) => same(d.evidenceRef, citation.evidenceRef));
	const section = docs.length === 1 ? docs[0].sections.find((s) => s.sectionId === citation.sectionId) : undefined;
	if (!section) return deny("invalid_citation");
	const bytes = Buffer.from(section.text, "utf8"),
		quote = Buffer.from(citation.quote, "utf8");
	if (
		citation.endByte <= citation.startByte ||
		citation.endByte > bytes.byteLength ||
		quote.toString("utf8") !== citation.quote ||
		!bytes.subarray(citation.startByte, citation.endByte).equals(quote) ||
		createHash("sha256").update(quote).digest("hex") !== citation.sha256
	)
		deny("invalid_citation");
	return citation;
}
export function buildDevelopmentPacket(plan: unknown, corpus: unknown, policy: unknown, proposalInput: unknown) {
	const parsed = parseDevelopmentInputs(plan, corpus, policy),
		core = reconcileParsed(parsed);
	let proposal: DevelopmentProposal;
	try {
		proposal = developmentProposalSchema.parse(structuredClone(proposalInput));
	} catch {
		return deny("invalid_proposal");
	}
	if (
		!unique(proposal.observations.map((v) => key(v.observationRef))) ||
		proposal.observations.some((v) => !parsed.plan.questions.some((q) => q.id === v.questionId))
	)
		deny("invalid_proposal");
	for (const row of proposal.observations)
		for (const cite of row.citations) validateDevelopmentCitation(parsed.corpus, cite);
	const coveredQuestionIds = [
		...new Set(proposal.observations.filter((v) => v.citations.length).map((v) => v.questionId)),
	].sort();
	const missingQuestionIds = parsed.plan.questions
		.map((q) => q.id)
		.filter((id) => !coveredQuestionIds.includes(id))
		.sort();
	const citations = proposal.observations.flatMap((v) => v.citations);
	const missingCitedEvidenceRefs = parsed.plan.requiredEvidenceRefs.filter(
		(r) => !citations.some((c) => same(c.evidenceRef, r)),
	);
	const exceptions = [
		...core.exceptions,
		...(missingQuestionIds.length ? [{ code: "missing_question_coverage", evidenceRefs: [] }] : []),
		...(missingCitedEvidenceRefs.length
			? [{ code: "missing_evidence_citation", evidenceRefs: missingCitedEvidenceRefs }]
			: []),
	];
	return {
		...core,
		summary: proposal.summary,
		observations: proposal.observations,
		coverage: {
			...core.coverage,
			requiredQuestionIds: parsed.plan.questions.map((q) => q.id).sort(),
			coveredQuestionIds,
			missingQuestionIds,
			missingCitedEvidenceRefs,
		},
		exceptions,
		status: exceptions.length ? ("needs-input" as const) : ("ready-for-review" as const),
	};
}
