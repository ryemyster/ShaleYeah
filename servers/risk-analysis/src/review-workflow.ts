import { type DraftedReviewOptions, DraftedReviewWorkflow, draftedReview, exactRefSchema } from "@shaleyeah/sdk";
import { z } from "zod";
import type { RiskAssessmentService } from "./risk-service.js";

const review = draftedReview({
	id: "risk",
	operation: "record_risk_assessment",
	// A stored appraisal is private, accepts no risk and can be undone, so the owner may let a policy
	// approve it (ADR 0005). Accepting a residual risk or relaxing the risk policy is no operation of this server.
	consequence: "private-record",
	destination: "private-risk-assessments",
	humanScope: "risk:human-review",
	employeeScopes: ["risk:review", "risk:assess"],
	packetVersion: "risk-review-0.1.0",
	payloadKey: "risk",
	payload: z.looseObject({ definition: z.looseObject({ modelRef: exactRefSchema }) }),
	requestedDecision:
		"Review the exact register, operator policy, complete joint-scenario assumptions, dependence, limitations, work, context and evaluation revisions before this private advisory record. The enrolled human owns residual risk acceptance; no capital, legal or operational action is authorized.",
});
export const {
	adapter: riskReviewAdapter,
	candidateSchema: riskCandidateSchema,
	parsePolicy: parseRiskReviewPolicy,
} = review;

/** Risk Analysis appraises the model again from the current sources, and refuses any other work. */
export class RiskReviewWorkflow extends DraftedReviewWorkflow<ReturnType<typeof review.payload>> {
	constructor(directory: string, options: DraftedReviewOptions<RiskAssessmentService>) {
		super(directory, options, review, ({ taskRef, payload, revision, who }) =>
			options.service.draft(taskRef, payload.definition.modelRef.id, revision, who),
		);
	}
}
