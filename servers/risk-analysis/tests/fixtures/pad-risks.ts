/** Three risks of one pad, for a rehearsal (`scripts/rehearse.mts`). All of it is made up. The base model keeps the operator's limits,
 * and the stress model exceeds two of them. */
import { horizon } from "./joint-risk.js";

const metadata = { version: "0.1.0", currency: "USD", horizon };
const at = (id: string) => ({ id, revision: "r1" });
const risk = (
	id: string,
	category: string,
	severity: string,
	[statement, consequence, severityBasis]: [string, string, string],
	mitigation: { state: string; ownerId: string; verificationRef: null },
	evidence: string,
) => ({
	riskRef: at(id),
	category,
	statement,
	consequence,
	severity,
	severityBasis,
	evidenceState: "supported",
	evidenceRefs: [at(evidence)],
	conflicts: [],
	mitigation,
});

export const register = {
	...metadata,
	entries: [
		risk(
			"disposal-cut",
			"regulatory",
			"medium",
			[
				"The agency limits water disposal after earthquakes nearby",
				"Water is trucked to another field, and costs rise",
				"The disposal well lies in an area that the agency watches",
			],
			{ state: "none", ownerId: "water-manager", verificationRef: null },
			"seismic-catalog.2025",
		),
		risk(
			"casing-failure",
			"operational",
			"high",
			[
				"The casing of a well fails during completion",
				"The well is repaired or lost, and production starts late",
				"One of the last nineteen wells of the operator had it",
			],
			{ state: "implemented", ownerId: "drilling-manager", verificationRef: null },
			"well-reports.2025",
		),
		risk(
			"thin-pay",
			"geological",
			"medium",
			[
				"The pay zone is thinner than mapped in the north of the pad",
				"The wells there recover less oil than planned",
				"Two logs cover the north, and none its edge",
			],
			{ state: "proposed", ownerId: "chief-geologist", verificationRef: null },
			"log-review.2025",
		),
	],
};
export const policy = {
	...metadata,
	policyRef: at("risk-policy.2026"),
	requiredCategories: ["geological", "operational", "regulatory"],
	escalateSeverities: ["high", "critical"],
	maxUnmitigatedSevereRisks: 1,
	maxExpectedLoss: 1_200_000,
	maxTailProbability: 0.12,
	lossThreshold: 3_000_000,
};

const STATES: [id: string, weight: number, risks: string[], loss: number][] = [
	["nothing-happens", 11, [], 0],
	["pay-is-thin", 4, ["thin-pay"], 1_800_000],
	["disposal-is-cut", 2, ["disposal-cut"], 600_000],
	["casing-fails", 1, ["casing-failure"], 3_200_000],
	["thin-and-cut", 1, ["thin-pay", "disposal-cut"], 2_500_000],
	["casing-and-cut", 1, ["casing-failure", "disposal-cut"], 4_100_000],
];
const model = (id: string, times: number, limitation: string) => ({
	...metadata,
	modelRef: at(id),
	method: "complete-joint-scenarios-v1",
	totalWeight: STATES.reduce((sum, [, weight]) => sum + weight, 0),
	exhaustiveWithinDeclaredModel: true,
	dependenceBasis: "The operator listed every joint outcome and gave it a weight",
	limitations: [limitation],
	states: STATES.map(([state, weight, risks, loss]) => ({
		stateRef: at(state),
		weight,
		riskRefs: risks.map(at),
		residualLoss: loss * times,
	})),
});
export const models = [
	model("joint.base", 1, "The weights are the operator's own judgment"),
	model("joint.stress", 1.5, "Every loss is half as much again, as if service costs rose. The weights are the same"),
];
