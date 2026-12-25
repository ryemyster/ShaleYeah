import { type DraftedReviewOptions, DraftedReviewWorkflow, draftedReview } from "@shaleyeah/sdk";
import type { z } from "zod";
import { findingSchema, type GeologyService } from "./geology-service.js";

const review = draftedReview({
	id: "geowiz",
	operation: "save_finding",
	destination: "private-reviewed-findings",
	humanScope: "geowiz:human-review",
	// A stored finding is private, commits nothing and can be undone, so the owner may let a policy approve it (ADR 0005).
	consequence: "private-record",
	employeeScopes: ["geowiz:review", "geowiz:save"],
	packetVersion: "geowiz-review-0.2.0",
	payloadKey: "finding",
	payload: findingSchema,
	sourceId: ({ dataSource }) => dataSource,
	requestedDecision:
		"Save the exact reviewed draft finding to private-reviewed-findings; no external commitment or shared promotion",
});
export const {
	adapter: geowizReviewAdapter,
	candidateSchema: reviewCandidateSchema,
	parsePolicy: parseReviewPolicy,
} = review;

/** Geowiz writes the work again from the current sources, and refuses any other. */
export class ReviewWorkflow extends DraftedReviewWorkflow<z.infer<typeof findingSchema>> {
	constructor(directory: string, options: DraftedReviewOptions<GeologyService>) {
		super(directory, options, review, ({ taskRef, payload, revision, who }) =>
			options.service.draft(taskRef, payload, revision, who),
		);
	}
}
