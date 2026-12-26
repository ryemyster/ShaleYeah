import { type DraftedReviewOptions, DraftedReviewWorkflow, draftedReview } from "@shaleyeah/sdk";
import { z } from "zod";
import type { ProductionForecastService } from "./forecast-service.js";

const review = draftedReview({
	id: "reservoir",
	operation: "record_forecast",
	// A stored forecast is private, commits nothing and can be undone, so the owner may let a policy
	// approve it (ADR 0005). Certifying reserves or changing a field is no operation of this server.
	consequence: "private-record",
	destination: "private-production-forecasts",
	humanScope: "reservoir:human-review",
	employeeScopes: ["reservoir:review", "reservoir:forecast"],
	packetVersion: "forecast-review-0.1.0",
	payloadKey: "forecast",
	payload: z.record(z.string(), z.unknown()),
	requestedDecision:
		"Review exact production sources, operating basis, fixed-b assumptions, observed diagnostics, context and forecast revision before recording this private advisory work. No reserves certification, field operation or capital commitment.",
});
export const {
	adapter: forecastReviewAdapter,
	candidateSchema: forecastCandidateSchema,
	parsePolicy: parseForecastReviewPolicy,
} = review;

/** Curve-smith calculates the forecasts again from the current sources, and refuses any other work. */
export class ProductionForecastWorkflow extends DraftedReviewWorkflow<Record<string, unknown>> {
	constructor(directory: string, options: DraftedReviewOptions<ProductionForecastService>) {
		super(directory, options, review, ({ taskRef, payload, revision, who }) =>
			options.service.draft(taskRef, payload.forecastIds, revision, who),
		);
	}
}
