import type { AutonomyPolicy, AutonomySettings, AutonomyStop } from "@shaleyeah/contracts/autonomy";

/**
 * What kind of effect an action has. Only a private, reversible record can ever be approved by a
 * policy. The others are the floor of ADR 0005: they need a person, and no setting changes that.
 */
export type ActionConsequence =
	"private-record" | "capital-commitment" | "binding-bid" | "legal-filing" | "external-publication" | "record-deletion";

/** Facts that the executing backend established itself. None of them comes from the employee. */
export interface AutonomyFacts {
	scope: { customerId: string; employeeId: string; assetId: string };
	capabilities: readonly string[];
	operation: string;
	/** An action that does not declare its consequence needs a person. */
	consequence: ActionConsequence | undefined;
	qualification: "fixture" | "live";
	/** When the work was submitted, and when the owner last changed the policies. */
	submittedAt: string;
	settingsSince: string;
	now: string;
	openBlockers: number;
	evidenceAsOf: readonly string[];
	/** The exact proposed action. Its numbers are checked against the policy's limits. */
	action: unknown;
	approvedToday: number;
}

export type AutonomyDecision =
	{ policy: AutonomyPolicy; reasons: [] } | { policy: undefined; reasons: [string, ...string[]] };

const person = (...reasons: [string, ...string[]]): AutonomyDecision => ({ policy: undefined, reasons });

/** Every value at this place in the action. In a list, each entry counts, so that a limit on one
 * forecast cannot let another one through. One that is missing or no number is `undefined`,
 * and so is an empty list. */
function valuesAt(action: unknown, names: string[]): (number | undefined)[] {
	if (Array.isArray(action)) return action.length ? action.flatMap((entry) => valuesAt(entry, names)) : [undefined];
	const [name, ...rest] = names;
	if (name === undefined) return [typeof action === "number" && Number.isFinite(action) ? action : undefined];
	if (typeof action !== "object" || action === null || !Object.hasOwn(action, name)) return [undefined];
	return valuesAt((action as Record<string, unknown>)[name], rest);
}

/** The policies that cover this work. One that asks for a person always wins. */
function applicable(settings: AutonomySettings, facts: AutonomyFacts): AutonomyPolicy[] | "human_review_policy" {
	const found = settings.policies.filter(
		({ operation, scope }) =>
			operation === facts.operation &&
			scope.customerId === facts.scope.customerId &&
			scope.employeeId === facts.scope.employeeId &&
			(scope.assetId === null || scope.assetId === facts.scope.assetId) &&
			(scope.capability === null || facts.capabilities.includes(scope.capability)),
	);
	return found.some(({ mode }) => mode === "human_review") ? "human_review_policy" : found;
}

function unmet({ conditions }: AutonomyPolicy, facts: AutonomyFacts): string[] {
	const now = Date.parse(facts.now);
	const oldest = now - conditions.maxEvidenceAgeSeconds * 1000;
	const fresh = (asOf: string) => Date.parse(asOf) >= oldest && Date.parse(asOf) <= now;
	const within = conditions.limits.every(({ field, minimum, maximum }) => {
		const allowed = (value?: number) =>
			value !== undefined && value >= (minimum ?? -Infinity) && value <= (maximum ?? Infinity);
		return valuesAt(facts.action, field.split(".")).every(allowed);
	});
	return [
		...(facts.openBlockers ? ["open_blockers"] : []),
		...(facts.evidenceAsOf.length && facts.evidenceAsOf.every(fresh) ? [] : ["stale_evidence"]),
		...(within ? [] : ["outside_limits"]),
		...(facts.approvedToday < conditions.maxPerDay ? [] : ["daily_limit"]),
		...(conditions.qualification === facts.qualification ? [] : ["qualification_level"]),
	];
}

/**
 * Decide whether a policy may stand in for a person, from facts alone. The answer is a person
 * whenever anything is missing, unclear or switched off. Qualification and scorecards are checked
 * after this, because they need other processes.
 */
export function decideAutonomy(settings: AutonomySettings, stop: AutonomyStop, facts: AutonomyFacts): AutonomyDecision {
	if (facts.consequence !== "private-record") return person("human_only_action");
	if (stop.stopAll || stop.stoppedEmployees.includes(facts.scope.employeeId)) return person("switched_off");
	const found = applicable(settings, facts);
	if (found === "human_review_policy") return person(found);
	const [policy, ...others] = found;
	if (!policy) return person("no_policy");
	if (others.length) return person("ambiguous_policies");
	if (!(Date.parse(policy.expiresAt) > Date.parse(facts.now))) return person("policy_expired");
	// A policy covers work submitted after it was set, so it cannot release what already waits.
	if (!(Date.parse(facts.submittedAt) > Date.parse(facts.settingsSince))) return person("submitted_before_policy");
	const [first, ...rest] = unmet(policy, facts);
	return first ? person(first, ...rest) : { policy, reasons: [] };
}

const APPROVER = /^autonomy:([a-z][a-z0-9._-]*):([a-z][a-z0-9._-]*)$/;

/** How a decision names the policy that made it, so that nobody mistakes it for a person. */
export const policyApprover = ({ id, revision }: { id: string; revision: string }) => `autonomy:${id}:${revision}`;

export function approvingPolicy(principalId: string): { id: string; revision: string } | undefined {
	const found = APPROVER.exec(principalId);
	return found ? { id: found[1], revision: found[2] } : undefined;
}
