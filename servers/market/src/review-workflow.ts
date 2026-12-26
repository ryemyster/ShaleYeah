import { type DraftedReviewOptions, DraftedReviewWorkflow, draftedReview, ReviewError } from "@shaleyeah/sdk";
import { z } from "zod";
import { MarketScenarioError } from "./market-scenario.js";
import type { MarketScenarioService } from "./market-service.js";

const review = draftedReview({
	id: "market",
	operation: "record_market_scenarios",
	// The stored packet is private and can be undone, so the owner may let a policy approve it (ADR 0005).
	// Trade, sign, bid or commit capital: none of this is an operation of this server.
	consequence: "private-record",
	destination: "private-market-scenarios",
	humanScope: "market:human-review",
	employeeScopes: ["market:review", "market:record"],
	packetVersion: "market-review-0.1.0",
	payloadKey: "market",
	payload: z.record(z.string(), z.unknown()),
	requestedDecision:
		"Review the exact mandate, source revisions, observation periods, frequency, region, native and normalized units, heat-content factors, commercial scenario assumptions, proposed interpretation, work, context and evaluations before recording this private scenario packet. Enrollment is operator-attested commercial review authority. This record grants no trading, contract, bid or capital authority.",
});
export const {
	adapter: marketReviewAdapter,
	candidateSchema: marketCandidateSchema,
	parsePolicy: parseMarketReviewPolicy,
} = review;
export type MarketReviewOptions = DraftedReviewOptions<MarketScenarioService>;

/** Market calculates the packet again from the current sources, and refuses any other work. */
export class MarketReviewWorkflow extends DraftedReviewWorkflow<Record<string, unknown>> {
	constructor(directory: string, options: MarketReviewOptions) {
		super(directory, options, review, async ({ taskRef, payload, revision, who }) => {
			try {
				// Only the words and the chosen series are taken over, and none of the numbers.
				return await options.service.draft(taskRef, payload.proposal, revision, who);
			} catch (error) {
				// A changed proposal is not a wrong argument here: the submission is not what Market drafted.
				if (error instanceof z.ZodError || error instanceof MarketScenarioError)
					throw new ReviewError("source_fidelity_mismatch");
				throw error;
			}
		});
	}
}
