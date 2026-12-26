import { type DraftedReviewOptions, DraftedReviewWorkflow, draftedReview } from "@shaleyeah/sdk";
import { z } from "zod";
import type { EconomicScenarioService } from "./scenario-service.js";

const review = draftedReview({
	id: "economics",
	operation: "record_scenario",
	// A stored scenario is private, commits nothing and can be undone, so the owner may let a policy
	// approve it (ADR 0005). Committing capital or submitting a bid is no operation of this server.
	consequence: "private-record",
	destination: "private-economic-scenarios",
	humanScope: "economics:human-review",
	employeeScopes: ["economics:review", "economics:scenario"],
	packetVersion: "economic-review-0.1.0",
	payloadKey: "scenario",
	payload: z.record(z.string(), z.unknown()),
	requestedDecision:
		"Review the exact financial sources, assumptions and scenario revision before recording this private advisory work. No capital commitment, bid submission or professional certification.",
});
export const {
	adapter: economicReviewAdapter,
	candidateSchema: economicCandidateSchema,
	parsePolicy: parseEconomicReviewPolicy,
} = review;

/** Econobot calculates the scenarios again from the current sources, and refuses any other work. */
export class EconomicScenarioWorkflow extends DraftedReviewWorkflow<Record<string, unknown>> {
	constructor(directory: string, options: DraftedReviewOptions<EconomicScenarioService>) {
		super(directory, options, review, ({ taskRef, payload, revision, who }) =>
			options.service.draft(taskRef, payload.scenarioIds, revision, who),
		);
	}
}
