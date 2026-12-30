/** The approved rules, and what each one finds. Rules are data: nobody can put code or a verdict in them. */
import { createHash } from "node:crypto";
import { type BoundSource, reviewJson } from "@shaleyeah/sdk";
import { z } from "zod";
import { decodeQAData, fieldName, type Observation, type QAData, type QARow, sourceMappingSchema } from "./qa-data.js";

const MAX_PLACES = 100;
const id = z
	.string()
	.min(1)
	.max(128)
	.regex(/^[a-zA-Z0-9._:-]+$/);
const common = {
	id,
	revision: id,
	version: z.literal("1").default("1"),
	sourceId: id,
	severity: z.enum(["critical", "major", "minor"]),
	repairOwner: id,
	applicable: z.boolean(),
};
/** Compares a value with the same well and period in another source. */
const comparison = { field: fieldName, referenceSourceId: id, tolerance: z.number().finite().nonnegative().max(1e12) };
const rule = z.discriminatedUnion("type", [
	z.object({ ...common, type: z.literal("completeness"), field: fieldName }).strict(),
	z.object({ ...common, type: z.literal("correctness"), ...comparison }).strict(),
	z
		.object({ ...common, type: z.literal("units"), field: fieldName, expectedUnit: z.string().min(1).max(128) })
		.strict(),
	z.object({ ...common, type: z.literal("identity"), expectedAssetId: id, expectedWellId: id }).strict(),
	z
		.object({
			...common,
			type: z.literal("duplication"),
			keys: z
				.array(z.enum(["wellId", "period", "id"]))
				.min(1)
				.max(3),
		})
		.strict(),
	z
		.object({ ...common, type: z.literal("freshness"), maxAgeSeconds: z.number().int().positive().max(315_360_000) })
		.strict(),
	z.object({ ...common, type: z.literal("provenance") }).strict(),
	z.object({ ...common, type: z.literal("contradiction"), ...comparison }).strict(),
]);
const isUnique = (values: string[]) => new Set(values).size === values.length;
export const qaProfileSchema = z
	.object({
		schemaVersion: z.literal("0.1.0"),
		id,
		revision: id,
		rules: z.array(rule).max(256),
		/** Where a table keeps its wells, periods and values. */
		sources: z.array(sourceMappingSchema).max(64).default([]),
	})
	.strict()
	.refine(({ rules }) => isUnique(rules.map(({ id }) => id)), "Duplicate rule identity")
	.refine(({ sources }) => isUnique(sources.map(({ sourceId }) => sourceId)), "Duplicate source mapping");
export type QAProfile = z.infer<typeof qaProfileSchema>;
type Rule = QAProfile["rules"][number];
type RuleOf<Type extends Rule["type"]> = Extract<Rule, { type: Type }>;

export type QAStatus = "PASS" | "FAIL" | "UNTESTED" | "ERROR" | "NOT_APPLICABLE";
/** What stands at a place, and what it was checked against. */
interface Facts {
	observed?: unknown;
	/** What the rule asks for. */
	expected?: unknown;
	/** What the other source of a comparison says. That does not make it the right value. */
	reference?: unknown;
	unit?: string;
	/** How far the two values of a comparison are apart, so that nobody has to work it out. */
	difference?: number;
	tolerance?: number;
	overTolerance?: number;
	/** The sources of a comparison that have no value there. */
	noValueIn?: string[];
}
/** What one row does wrong, or what is missing to say so. */
interface Remark extends Facts {
	kind: "defect" | "untested";
	/** The place inside the row, such as `/wellId`. */
	part?: string;
	reason: string;
}
interface Place extends Facts {
	location: string;
	wellId?: string;
	reason: string;
}
export interface QARuleResult {
	rule: { id: string; revision: string; version: string };
	type: Rule["type"];
	status: QAStatus;
	reason: string;
	severity: string;
	repairOwner: string;
	evidenceIds: string[];
	defects: Place[];
	omittedDefects: number;
	/** Rows that the rule could not check. They are no defect, and they did not pass. */
	untestedRows: Place[];
	omittedUntestedRows: number;
	inspectedRows: number;
	assessmentComplete: boolean;
	rowCounts: { total: number; evaluated: number; passed: number; failed: number; untested: number };
}
/** A source as the rules see it: its rows, or why there are none. */
interface Checked {
	evidence?: BoundSource["source"]["evidence"];
	data?: QAData;
	/** The rows of each well and period. */
	matches: Map<string, QARow[]>;
	status: "read" | "unavailable" | "changed" | "malformed";
}

const defect = (part: string, reason: string, observed?: unknown, expected?: unknown): Remark => ({
	kind: "defect",
	part,
	reason,
	observed,
	expected,
});
const untested = (reason: string, facts: Facts & { part?: string } = {}): Remark => ({
	kind: "untested",
	reason,
	...facts,
});
const matchKey = ({ assetId, wellId, period }: QARow) =>
	assetId && wellId && period ? reviewJson([assetId, wellId, period]) : undefined;
const fieldOf = ({ fields }: QARow, name: string): Observation | undefined =>
	Object.hasOwn(fields, name) ? fields[name] : undefined;
type Known = Observation & { value: NonNullable<Observation["value"]> };
const isKnown = (fact: Observation | undefined): fact is Known =>
	fact !== undefined && fact.value !== undefined && fact.value !== null && fact.basis !== "unknown";

type Comparison = RuleOf<"correctness" | "contradiction">;

/** Both values as they stand, and which source has none. */
function withoutValue(rule: Comparison, actual?: Observation, other?: Observation): Remark {
	const missing = [isKnown(actual) ? [] : rule.sourceId, isKnown(other) ? [] : rule.referenceSourceId];
	return untested("comparison_observation_missing", {
		part: `/fields/${rule.field}/value`,
		observed: actual?.value ?? null,
		reference: other?.value ?? null,
		unit: actual?.unit ?? other?.unit,
		noValueIn: missing.flat(),
	});
}
/** Twelve digits, because 0.3 - 0.1 is not exactly 0.2 in a computer. */
const exact = (value: number) => Number(value.toPrecision(12));
/** Two known values in the same unit. Words are equal or not, and only numbers have a difference. */
function compareValues({ type, field, tolerance }: Comparison, { value: observed, unit }: Known, reference: unknown) {
	if (observed === reference) return [];
	const reason = type === "contradiction" ? "cross_role_contradiction" : "reference_value_mismatch";
	const found: Remark = { kind: "defect", part: `/fields/${field}/value`, reason, observed, reference, unit };
	if (typeof observed !== "number" || typeof reference !== "number") return [found];
	const apart = Math.abs(observed - reference);
	if (apart <= tolerance) return [];
	return [{ ...found, difference: exact(apart), tolerance, overTolerance: exact(apart - tolerance) }];
}
function compare(rule: Comparison, row: QARow, reference: Checked): Remark[] {
	const { field } = rule;
	const key = matchKey(row);
	if (!key) return [untested("comparison_identity_missing")];
	const counterparts = reference.matches.get(key) ?? [];
	if (counterparts.length !== 1) return [untested("reference_identity_missing_or_ambiguous")];
	const actual = fieldOf(row, field);
	const other = fieldOf(counterparts[0], field);
	if (!isKnown(actual) || !isKnown(other)) return [withoutValue(rule, actual, other)];
	if (actual.basis !== other.basis)
		return [untested("comparison_basis_requires_review", { observed: actual.basis, reference: other.basis })];
	if (!actual.unit || actual.unit !== other.unit) {
		const units = { observed: actual.unit, reference: other.unit };
		return [{ kind: "defect", part: `/fields/${field}/unit`, reason: "comparison_unit_mismatch", ...units }];
	}
	return compareValues(rule, actual, other.value);
}
function checkAge({ asOf }: QARow, maxAgeSeconds: number, evaluatedAt: string): Remark[] {
	const age = Date.parse(evaluatedAt) - Date.parse(asOf ?? "");
	if (age >= 0 && age <= maxAgeSeconds * 1000) return [];
	return [defect("/asOf", "missing_future_or_stale_observation", asOf, { evaluatedAt, maxAgeSeconds })];
}
function checkIdentity({ assetId, wellId }: QARow, rule: RuleOf<"identity">): Remark[] {
	return [
		...(assetId === rule.expectedAssetId
			? []
			: [defect("/assetId", "asset_identity_mismatch", assetId, rule.expectedAssetId)]),
		...(wellId === rule.expectedWellId
			? []
			: [defect("/wellId", "well_identity_mismatch", wellId, rule.expectedWellId)]),
	];
}
function checkField(row: QARow, rule: RuleOf<"completeness" | "units">): Remark[] {
	const fact = fieldOf(row, rule.field);
	const part = `/fields/${rule.field}`;
	if (rule.type === "units")
		return fact?.unit === rule.expectedUnit
			? []
			: [defect(`${part}/unit`, "unit_mismatch", fact?.unit, rule.expectedUnit)];
	return isKnown(fact)
		? []
		: [defect(`${part}/value`, "required_observation_missing", fact?.value, "non-null explicit observation")];
}
/** The second row with the same key is the defect, and not the first. */
function checkRepeats(keys: RuleOf<"duplication">["keys"]) {
	const seen = new Set<string>();
	return (row: QARow): Remark[] => {
		const values = keys.map((key) => row[key]);
		if (values.includes(undefined)) return [untested("duplicate_key_missing")];
		const key = reviewJson(values);
		const repeated = seen.has(key);
		seen.add(key);
		return repeated ? [defect("", "duplicate_composite_key", values, "unique composite key")] : [];
	};
}

/** The check that a rule makes on one row. */
function checkFor(rule: Rule, reference: Checked | undefined, evaluatedAt: string): (row: QARow) => Remark[] {
	switch (rule.type) {
		// The connector has already proven the approved revision, its hash, its place and its usage policy.
		case "provenance":
			return () => [];
		case "duplication":
			return checkRepeats(rule.keys);
		case "identity":
			return (row) => checkIdentity(row, rule);
		case "freshness":
			return (row) => checkAge(row, rule.maxAgeSeconds, evaluatedAt);
		case "completeness":
		case "units":
			return (row) => checkField(row, rule);
		default:
			return (row) => compare(rule, row, reference as Checked);
	}
}

const present = <Values extends object>(values: Values) =>
	Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as Values;
/** Go through all rows, and keep the first hundred places of each kind. The counts are always of all rows. */
function inspectRows({ rows, locate }: QAData, check: (row: QARow) => Remark[]) {
	const remarks = rows.map(check);
	const isDefect = ({ kind }: Remark) => kind === "defect";
	const failed = remarks.filter((found) => found.some(isDefect)).length;
	const untested = remarks.filter((found) => found.length && !found.some(isDefect)).length;
	const places = (wanted: Remark["kind"]) =>
		remarks.flatMap((found, index) =>
			found.flatMap(({ kind, part = "", reason, ...facts }): Place[] =>
				kind === wanted
					? [present({ location: locate(index, part), wellId: rows[index].wellId, reason, ...facts })]
					: [],
			),
		);
	const [defects, untestedRows] = [places("defect"), places("untested")];
	const evaluated = rows.length - untested;
	return {
		defects: defects.slice(0, MAX_PLACES),
		omittedDefects: Math.max(0, defects.length - MAX_PLACES),
		untestedRows: untestedRows.slice(0, MAX_PLACES),
		omittedUntestedRows: Math.max(0, untestedRows.length - MAX_PLACES),
		rowCounts: { total: rows.length, evaluated, passed: evaluated - failed, failed, untested },
	};
}
function outcome({ failed, untested }: QARuleResult["rowCounts"]): Pick<QARuleResult, "status" | "reason"> {
	if (failed) return { status: "FAIL", reason: "observed_defects" };
	if (untested) return { status: "UNTESTED", reason: "required_comparison_or_key_missing" };
	return { status: "PASS", reason: "all_applicable_assertions_held" };
}

/** The result of a rule before anything ran. */
function untestedResult(rule: Rule, { evidence }: Checked): QARuleResult {
	const { id, revision, version, type, severity, repairOwner } = rule;
	return {
		rule: { id, revision, version },
		type,
		status: "UNTESTED",
		reason: "",
		severity,
		repairOwner,
		evidenceIds: evidence ? [evidence.id] : [],
		defects: [],
		omittedDefects: 0,
		untestedRows: [],
		omittedUntestedRows: 0,
		inspectedRows: 0,
		assessmentComplete: false,
		rowCounts: { total: 0, evaluated: 0, passed: 0, failed: 0, untested: 0 },
	};
}
/** What a rule says about a source that has no rows for it. */
function withoutRows(rule: Rule, { status, data }: Checked): Partial<QARuleResult> | undefined {
	const changed = "not_the_approved_revision";
	if (status === "unavailable") return { reason: "source_unavailable" };
	if (status === "malformed") return { status: "ERROR", reason: "unsupported_or_malformed_source" };
	if (status === "changed" && rule.type === "provenance")
		return { status: "FAIL", assessmentComplete: true, reason: changed, defects: [{ location: "", reason: changed }] };
	if (status === "changed") return { status: "ERROR", reason: changed };
	return data?.rows.length ? undefined : { reason: "no_observations" };
}

const absent: Checked = { status: "unavailable", matches: new Map() };
function check(source: BoundSource, scope: QAInput["scope"], profile: QAProfile): Checked {
	const { evidence } = source.source;
	const matches: Checked["matches"] = new Map();
	try {
		const mapping = profile.sources.find(({ sourceId }) => sourceId === evidence.id);
		const data = decodeQAData(source, scope, mapping);
		for (const row of data.rows) {
			const key = matchKey(row);
			const same = key && matches.get(key);
			if (same) same.push(row);
			else if (key) matches.set(key, [row]);
		}
		return { status: "read", evidence, data, matches };
	} catch {
		return { status: "malformed", evidence, matches };
	}
}
/** What the code of a failed read means for a rule. */
const unreadStatus = (code: string): Checked["status"] =>
	code === "revision_mismatch" ? "changed" : code === "conflicting_evidence" ? "malformed" : "unavailable";

export interface QAInput {
	scope: { customerId: string; assetId: string; taskId: string; employeeId: string };
	profile: QAProfile;
	/** The files as the connector returned them. */
	sources: readonly BoundSource[];
	/** The files of the task that could not be read, and why. */
	unread: readonly { id: string; code: string }[];
	evaluatedAt: string;
}
/** Run the approved rules. This function grants no access, and its result is a check of data and no certificate. */
export function evaluateQARules({ scope, profile, sources, unread, evaluatedAt }: QAInput) {
	const checked = new Map<string, Checked>([
		...sources.map((source) => [source.source.artifact.id, check(source, scope, profile)] as const),
		...unread.map(({ id, code }) => [id, { ...absent, status: unreadStatus(code) }] as const),
	]);
	const { id, revision } = profile;
	const profileRef = { id, revision, sha256: createHash("sha256").update(reviewJson(profile)).digest("hex") };
	const evaluate = (rule: Rule): QARuleResult => {
		const source = checked.get(rule.sourceId) ?? absent;
		const result = untestedResult(rule, source);
		if (!rule.applicable) return { ...result, status: "NOT_APPLICABLE", reason: "excluded_by_approved_profile" };
		const nothing = withoutRows(rule, source);
		if (nothing) return { ...result, ...nothing };
		const { rows } = source.data as QAData;
		const reference = "referenceSourceId" in rule ? (checked.get(rule.referenceSourceId) ?? absent) : undefined;
		if (reference && !reference.data?.rows.length)
			return { ...result, inspectedRows: rows.length, reason: "reference_unavailable" };
		const found = inspectRows(source.data as QAData, checkFor(rule, reference, evaluatedAt));
		return {
			...result,
			...found,
			...outcome(found.rowCounts),
			evidenceIds: [source, reference].flatMap((used) => used?.evidence?.id ?? []),
			inspectedRows: rows.length,
			assessmentComplete: found.rowCounts.untested === 0,
		};
	};
	return summary(profile.rules.map(evaluate), { scope, profile: profileRef, evaluatedAt });
}

function overall({ failed, errors, untested, total, applicable }: Record<string, number>): QAStatus {
	if (failed) return "FAIL";
	if (errors) return "ERROR";
	if (untested || !total) return "UNTESTED";
	if (!applicable) return "NOT_APPLICABLE";
	return "PASS";
}
function summary<Header extends object>(results: QARuleResult[], header: Header) {
	const count = (status: QAStatus) => results.filter((result) => result.status === status).length;
	const [passed, failed, notApplicable] = [count("PASS"), count("FAIL"), count("NOT_APPLICABLE")];
	const counts = {
		total: results.length,
		applicable: results.length - notApplicable,
		evaluated: passed + failed,
		passed,
		failed,
		untested: count("UNTESTED"),
		errors: count("ERROR"),
		notApplicable,
	};
	const complete = results.filter(({ assessmentComplete }) => assessmentComplete).length;
	return {
		schemaVersion: "0.1.0" as const,
		kind: "qa-rule-results" as const,
		...header,
		status: overall(counts),
		results,
		counts,
		passRate: counts.evaluated ? passed / counts.evaluated : null,
		coverage: counts.applicable ? complete / counts.applicable : null,
		disclosures: ["Observed configured data checks; no professional or regulatory certification"],
	};
}
