/** A risk appraisal as the employee reads it. The packet for the review keeps every value as it was calculated. */
import { readableAmount, readablePercent } from "@shaleyeah/sdk";
import type { JointModel, RiskPolicy, RiskRegister } from "./joint-scenarios.js";
import type { RiskAssessmentService } from "./risk-service.js";

type Returned<Name extends "inspect" | "compare"> = Awaited<ReturnType<RiskAssessmentService[Name]>>;
type Analysis = Returned<"compare">["analyses"][number];
type Entry = RiskRegister["entries"][number];
type Declared = Returned<"inspect">["register"][number];
type Observed = Returned<"inspect">["observedEvidence"][number];
type State = JointModel["states"][number];

const HOLDS_FOR =
	"The declared models only. For another chance, loss, limit or mitigation there is no result here until the operator declares a model or a policy with it";
const EXCEEDED =
	"The risk owner decides about an exceeded limit in the review system. Other weights or another model would only hide it. What can be done is the open mitigation of a risk";
const MOST_RISKS = 20;
const MOST_PAIRS = 20;
const MOST_LETTERS = 400;
/** Up to here every model is compared with every other one, and beyond only with the first. */
const MOST_COMPARED = 4;

const SEVERITY = ["critical", "high", "unknown", "medium", "low"];
const bySeverity = (a: Entry, b: Entry) => SEVERITY.indexOf(a.severity) - SEVERITY.indexOf(b.severity);
const short = (text: string) => (text.length > MOST_LETTERS ? `${text.slice(0, MOST_LETTERS)}…` : text);
const names = (ids: string[]) => ids.join(", ");
const and = (ids: string[]) => ids.join(" and ");
const riskOf = (state: State) => state.riskRefs.map(({ id }) => id).sort();

/** Each limit beside its value. A model that got them apart took the distance to another model for the distance to the limit. */
function limitsOf({ risk: { summary, coverage, definition } }: Analysis, policy: RiskPolicy) {
	const money = (value: number) => `${readableAmount(value)} ${definition.currency}`;
	const { expectedLoss, probabilityLossAtOrAbove: chance } = summary;
	const { unmitigatedSevereRiskIds: severe, missingCategories, unsupportedRiskIds, conflictingRiskIds } = coverage;
	const isSevereKept = severe.length <= policy.maxUnmitigatedSevereRisks;
	const checks: [isKept: boolean, words: string, tooMuch?: string][] = [
		[
			coverage.expectedLossWithinLimit,
			`The expected loss is ${money(expectedLoss)}, and the policy allows ${money(policy.maxExpectedLoss)}`,
			money(expectedLoss - policy.maxExpectedLoss),
		],
		[
			coverage.tailProbabilityWithinLimit,
			`The chance of losing ${money(policy.lossThreshold)} or more is ${readablePercent(chance)}, and the policy allows ${readablePercent(policy.maxTailProbability)}`,
			points(chance - policy.maxTailProbability),
		],
		[
			isSevereKept,
			severe.length
				? `${severe.length} severe ${severe.length === 1 ? "risk has" : "risks have"} no verified mitigation (${names(severe)})${isSevereKept ? ". That is allowed: the policy allows" : ", and the policy allows"} ${policy.maxUnmitigatedSevereRisks}`
				: `No severe risk is without a verified mitigation, and the policy allows ${policy.maxUnmitigatedSevereRisks}`,
		],
		missingCategories.length
			? [false, `No risk of the register has the category ${names(missingCategories)}, which the policy requires`]
			: [true, "The register has every category that the policy requires"],
	];
	for (const [ids, words] of [
		[unsupportedRiskIds, "has no evidence that supports it"],
		[conflictingRiskIds, "has evidence that disagrees"],
		[coverage.unknownSeverityRiskIds, "has no declared severity"],
	] as const)
		for (const id of ids) checks.push([false, `${id} ${words}`]);
	const said = (kept: boolean) =>
		checks
			.filter(([isKept]) => isKept === kept)
			.map(([, words, tooMuch]) => (kept || !tooMuch ? words : `${words}. That is ${tooMuch} too much`));
	const exceeded = said(false);
	return { exceeded: exceeded.length ? exceeded : "none", kept: said(true) };
}

function points(difference: number) {
	const value = readableAmount(Math.abs(difference) * 100);
	return `${value} percentage ${value === "1" ? "point" : "points"}`;
}

const largestOf = (states: State[]) =>
	states.filter(({ weight }) => weight > 0).reduce((a, b) => (b.residualLoss > a.residualLoss ? b : a));

function lossOf({ risk: { summary, definition }, states }: Analysis) {
	const money = (value: number) => `${readableAmount(value)} ${definition.currency}`;
	const { p10, p50, p90 } = summary.lossQuantiles;
	const largest = largestOf(states);
	const happening = riskOf(largest);
	const when = happening.length ? `if ${and(happening)} ${happening.length > 1 ? "happen" : "happens"}` : "in any case";
	const { start, end } = definition.horizon;
	return {
		expected: `${money(summary.expectedLoss)}. The average over all declared outcomes, weighted`,
		p10: `${money(p10)}. In at least 10% of the weight the loss is at most this`,
		p50: `${money(p50)}. In at least half of the weight the loss is at most this`,
		p90: `${money(p90)}. In at least 90% of the weight the loss is at most this`,
		largest: `${money(largest.residualLoss)}, ${when}. That has ${readablePercent(largest.weight / definition.totalWeight)} of the weight`,
		period: `${start.slice(0, 10)} to ${end.slice(0, 10)}, not discounted`,
	};
}

/** How many risks happen at once, and how often. */
function risksAtOnce(possible: State[], totalWeight: number) {
	const counts = possible.map(({ riskRefs: { length } }) => length);
	const weightOf = (count: number) =>
		possible.reduce((sum, { weight }, index) => sum + (counts[index] === count ? weight : 0), 0);
	const words = [...new Set(counts)]
		.sort((a, b) => a - b)
		.map((count) => `${count || "none"} in ${readablePercent(weightOf(count) / totalWeight)} of the weight`);
	return [...words, `never more than ${Math.max(...counts)}`];
}

/** The pairs in words. "They tend to occur together" was said of every pair, and "all three" of a model that has no such outcome. */
function togetherOf({ risk: { correlations, occurrence, definition, dependenceBasis }, states }: Analysis) {
	const possible = states.filter(({ weight }) => weight > 0);
	const isAbsent = (id: string) => occurrence.some(({ riskId, probability }) => riskId === id && probability === 0);
	const pairs = correlations.map(({ riskIds, correlation: { value } }) => {
		const both = possible
			.filter((state) => riskIds.every((id) => state.riskRefs.some((ref) => ref.id === id)))
			.reduce((sum, { weight }) => sum + weight, 0);
		const share = both ? `in ${readablePercent(both / definition.totalWeight)} of the weight` : "never";
		if (value === null) {
			const absent = riskIds.find(isAbsent);
			return `${and(riskIds)}: ${share} (${absent ? `${absent} is in no outcome` : "one of them is in every outcome"})`;
		}
		const rounded = Number(value.toPrecision(3));
		const often = rounded === 0 ? "as often as" : value > 0 ? "more often than" : "less often than";
		return `${and(riskIds)}: ${share}, ${often} by chance (correlation ${rounded})`;
	});
	const more = pairs.length - MOST_PAIRS;
	return {
		risksAtOnce: risksAtOnce(possible, definition.totalWeight),
		pairs: [...pairs.slice(0, MOST_PAIRS), ...(more > 0 ? [`and ${more} more pairs`] : [])],
		why: dependenceBasis,
	};
}

/** What separates two lists of outcomes. A model called the same weights "doubled", and the higher losses "a higher chance". */
function outcomesCompared(own: Analysis, other: Analysis) {
	const base = new Map(other.states.map((state) => [state.stateRef.id, state]));
	const isSameList =
		own.states.length === other.states.length &&
		own.states.every((state) => {
			const same = base.get(state.stateRef.id);
			return same && names(riskOf(state)) === names(riskOf(same));
		});
	if (!isSameList) return "They list different outcomes";
	const matched = own.states.map((state) => [state, base.get(state.stateRef.id)!] as const);
	const shareOf = (analysis: Analysis, { weight }: State) => weight / analysis.risk.definition.totalWeight;
	const weights = matched.filter(([a, b]) => Math.abs(shareOf(own, a) - shareOf(other, b)) > 1e-12).length;
	const losses = matched.filter(([a, b]) => a.residualLoss !== b.residualLoss);
	const ratios = matched
		.filter(([a, b]) => a.residualLoss || b.residualLoss)
		.map(([a, b]) => a.residualLoss / b.residualLoss);
	const isOneRatio = ratios.every((ratio) => ratio > 0 && Number.isFinite(ratio) && Math.abs(ratio - ratios[0]) < 1e-9);
	const { id } = other.risk.definition.modelRef;
	// The higher one is 100% plus this, also seen from the lower one. With "33.3% lower" there, a model said "33.3% higher" here.
	const higher = (ratio: number) => `${readablePercent(ratio - 1)} higher than`;
	const count = own.states.length;
	return [
		weights
			? `The same outcomes. ${weights} of ${count} have another weight`
			: "The same outcomes with the same weights",
		losses.length === 0
			? "The losses are the same"
			: isOneRatio
				? ratios[0] > 1
					? `Every loss is ${higher(ratios[0])} in ${id}`
					: `Every loss is lower. In ${id} it is ${higher(1 / ratios[0])} here`
				: `${losses.length} of ${count} have another loss`,
	].join(". ");
}

/** Each model says it in its own direction, because a difference that is said once gets turned around. */
function comparedWith(own: Analysis, other: Analysis) {
	const { currency } = own.risk.definition;
	const moreOrLess = (value: number, base: number, words: string) =>
		value === base ? "the same" : `${words} ${value > base ? "more" : "less"}`;
	const money = (value: number, base: number) =>
		moreOrLess(value, base, `${readableAmount(Math.abs(value - base))} ${currency}`);
	const [a, b] = [own.risk.summary, other.risk.summary];
	return {
		other: other.risk.definition.modelRef.id,
		outcomes: outcomesCompared(own, other),
		expectedLoss: money(a.expectedLoss, b.expectedLoss),
		p90: money(a.lossQuantiles.p90, b.lossQuantiles.p90),
		largest: money(largestOf(own.states).residualLoss, largestOf(other.states).residualLoss),
		chanceOfLargeLoss: moreOrLess(
			a.probabilityLossAtOrAbove,
			b.probabilityLossAtOrAbove,
			points(a.probabilityLossAtOrAbove - b.probabilityLossAtOrAbove),
		),
	};
}

function shownModel(analysis: Analysis, policy: RiskPolicy, others: Analysis[] = []) {
	const { definition, occurrence, limitations } = analysis.risk;
	return {
		model: definition.modelRef.id,
		limits: limitsOf(analysis, policy),
		loss: lossOf(analysis),
		chances: occurrence.map(({ riskId, probability }) => `${riskId} ${readablePercent(probability)}`),
		chancesAre:
			"The weights that were declared for the outcomes with this risk. They are the operator's assumptions, and nobody measured them",
		together: togetherOf(analysis),
		...(others.length ? { comparedWithOthers: others.map((other) => comparedWith(analysis, other)) } : {}),
		limitations,
	};
}

const MITIGATION = {
	none: "none",
	proposed: "proposed, and not done yet",
	implemented: "implemented, and nobody has verified it",
	verified: "verified",
};
const isUnproven = ({ mitigation: { state, verificationRef } }: Entry) =>
	state === "verified" && verificationRef === null;
const mitigationOf = (entry: Entry) =>
	isUnproven(entry) ? "called verified, but nothing proves it" : MITIGATION[entry.mitigation.state];

/** Asked what can be done about an exceeded limit, a model proposed to adjust the assumptions. The register has the real answer. */
function whatCanBeDone(register: Entry[]) {
	const open = [...register]
		.sort(bySeverity)
		.filter((entry) => entry.mitigation.state !== "verified" || isUnproven(entry))
		.slice(0, MOST_RISKS)
		.map((entry) => `${entry.riskRef.id}: ${mitigationOf(entry)}. ${entry.mitigation.ownerId} has to deal with it`);
	return {
		openMitigations: open.length ? open : "none. Every mitigation is verified",
		exceededLimit: EXCEEDED,
	};
}

export function shownComparison({ taskRef, sourceArtifacts, analyses, policy, register }: Returned<"compare">) {
	const others = (analysis: Analysis) =>
		(analyses.length > MOST_COMPARED ? analyses.slice(0, 1) : analyses).filter((other) => other !== analysis);
	return {
		taskRef,
		holdsFor: HOLDS_FOR,
		models: analyses.map((analysis) => shownModel(analysis, policy, others(analysis))),
		whatCanBeDone: whatCanBeDone(register),
		sourceArtifacts,
	};
}

function shownRisk(entry: Declared, policy: RiskPolicy) {
	const { severity } = entry;
	const isEscalated = policy.escalateSeverities.some((level) => level === severity);
	return {
		risk: entry.riskRef.id,
		category: entry.category,
		severity:
			severity === "unknown"
				? "unknown. Nobody has declared it"
				: `${severity}${isEscalated ? ", and the policy escalates it" : ""}`,
		responsible: entry.mitigation.ownerId,
		whatCanHappen: short(entry.statement),
		consequence: short(entry.consequence),
		whyThisSeverity: short(entry.severityBasis),
		mitigation: mitigationOf(entry),
		evidence: entry.evidenceState,
		...(entry.conflicts.length ? { conflicts: entry.conflicts.map(short) } : {}),
		evidenceToRead: entry.suppliedEvidence.map(({ id }) => id),
		evidenceSeenByOperatorOnly: entry.evidenceSeenByOperatorOnly,
	};
}

/** What a table of past events holds. "What was recorded" stands beside it, because a model made a yearly chance of it. */
function shownEvents(observed: Observed) {
	const source = observed.sourceRef.id;
	if (!("rowCount" in observed)) return { source, recorded: "A document. Read it with read_risk_source" };
	const amounts = observed.amounts.map(({ field, unit, lowest, highest, notReported }) =>
		lowest === null
			? `${field}: not reported`
			: `${field} from ${lowest} to ${highest} ${unit}${notReported ? `, not reported in ${notReported}` : ""}`,
	);
	const periods = observed.periods.map(({ field, first, last }) => `${field} from ${first} to ${last}`);
	return {
		source,
		recorded: [`${observed.rowCount} events`, ...periods, ...amounts].join(". "),
		meaning: "What was recorded. It is no chance, no rate and no forecast, and no model uses it",
	};
}

function limitWords(policy: RiskPolicy) {
	const money = (value: number) => `${readableAmount(value)} ${policy.currency}`;
	return [
		`The expected loss may be at most ${money(policy.maxExpectedLoss)}`,
		`The chance of losing ${money(policy.lossThreshold)} or more may be at most ${readablePercent(policy.maxTailProbability)}`,
		`At most ${policy.maxUnmitigatedSevereRisks} risk of ${policy.escalateSeverities.join(" or ")} severity may be without a verified mitigation`,
		`The register needs risks of these categories: ${names(policy.requiredCategories)}`,
	];
}

export function shownInputs(inputs: Returned<"inspect">) {
	const { taskRef, sourceArtifacts, register, registerSource, policy, analyses, observedEvidence } = inputs;
	const sorted = [...register].sort(bySeverity);
	const more = sorted.length - MOST_RISKS;
	return {
		taskRef,
		holdsFor: HOLDS_FOR,
		risks: sorted.slice(0, MOST_RISKS).map((entry) => shownRisk(entry, policy)),
		...(more > 0 ? { moreRisks: `${more} more in ${registerSource}, none of them more severe` } : {}),
		limits: limitWords(policy),
		whatCanBeDone: EXCEEDED,
		models: analyses.map((analysis) => ({
			model: analysis.risk.definition.modelRef.id,
			outcomes: analysis.states.length,
			limits: limitsOf(analysis, policy),
			limitations: analysis.risk.limitations,
		})),
		howToGetTheirResults:
			"Call compare_risk_scenarios. It calculates the losses, the chances and each limit at once, and nobody has to do anything before",
		...(observedEvidence.length ? { pastEvents: observedEvidence.map(shownEvents) } : {}),
		whatNobodyChecked:
			"The operator declared the risks, chances and losses. Risk Analysis checks that they belong together, and not whether they are right",
		sourceArtifacts,
	};
}
