import { type DraftedReviewOptions, DraftedReviewWorkflow, draftedReview, ReviewError } from "@shaleyeah/sdk";
import { z } from "zod";
import { ReportError } from "./report.js";
import type { ReportService } from "./report-service.js";

const review = draftedReview({
	id: "reporter",
	operation: "release_report",
	// The report goes to a private store and can be undone, so the owner may let a policy approve it (ADR 0005).
	// Publish or send it: neither is an operation of this server.
	consequence: "private-record",
	// An unknown value, and work that no person has approved yet, are what the owner of the report has to see.
	asksPerson: ({ openPoints, sources }) =>
		openPoints.unknown.length > 0 || sources.some(({ approvedBy }) => approvedBy !== "person"),
	destination: "private-reviewed-reports",
	humanScope: "reporter:human-review",
	employeeScopes: ["reporter:review", "reporter:release"],
	packetVersion: "reporter-review-0.1.0",
	payloadKey: "publication",
	payload: z.looseObject({
		written: z.unknown(),
		openPoints: z.looseObject({ unknown: z.array(z.unknown()) }),
		sources: z.array(z.looseObject({ approvedBy: z.string() })),
	}),
	requestedDecision:
		"Approve the exact report revision for the configured private reviewed-reports destination. No external send, no professional certification and no investment decision.",
});
export const {
	adapter: reporterReviewAdapter,
	candidateSchema: reportCandidateSchema,
	parsePolicy: parseReportReviewPolicy,
} = review;

/** The Reporter assembles the report again from the current sources and the stored words, and refuses any other. */
export class ReportReviewWorkflow extends DraftedReviewWorkflow<ReturnType<typeof review.payload>> {
	constructor(directory: string, options: DraftedReviewOptions<ReportService>) {
		super(directory, options, review, async ({ taskRef, payload, revision, who }) => {
			try {
				return await options.service.compose(taskRef, payload.written, revision, who);
			} catch (error) {
				if (error instanceof z.ZodError) throw new ReviewError("source_fidelity_mismatch");
				if (error instanceof ReportError) throw new ReviewError(error.code);
				throw error;
			}
		});
	}
}
