import { type DraftedReviewOptions, DraftedReviewWorkflow, draftedReview, ReviewError } from "@shaleyeah/sdk";
import { z } from "zod";
import { InvestmentPacketError } from "./investment-packet.js";
import type { InvestmentPacketService } from "./investment-service.js";

const review = draftedReview({
	id: "investment",
	operation: "record_investment_packet",
	// The stored packet is private and can be undone, so the owner may let a policy approve it (ADR 0005).
	// Commit capital, make an offer, certify reserves or publish: none of this is an operation of this server.
	consequence: "private-record",
	// Outside the mandate, a specialist's dissent and an open conflict are what the investment owner is there for.
	asksPerson: ({ mandateAssessment, specialistReviews, conflicts }) =>
		mandateAssessment !== "within-declared-mandate" ||
		specialistReviews.some(({ dissent }) => dissent.length > 0) ||
		conflicts.some(({ status }) => status === "unresolved"),
	destination: "private-investment-packets",
	humanScope: "investment:human-review",
	employeeScopes: ["investment:review", "investment:record"],
	packetVersion: "investment-review-0.1.0",
	payloadKey: "investment",
	payload: z.looseObject({
		mandateAssessment: z.string(),
		specialistReviews: z.array(z.looseObject({ dissent: z.array(z.string()) })),
		conflicts: z.array(z.looseObject({ status: z.string() })),
	}),
	requestedDecision:
		"Inspect exact case/source/mandate revisions, original specialist work/request/decision and enrolled reviewer policies, matching numerical currencies/units/periods/bases, bid/spend/funding and portfolio comparisons, original dissent/conflicts/limits, citations and work/context/installed qualification. Enrollment is operator-attested private advisory review authority only. Private recording grants no investment/capital approval, binding bid/transaction, professional/legal/fiduciary conclusion, disclosure, publication or shared-memory authority.",
});
export const {
	adapter: investmentReviewAdapter,
	candidateSchema: investmentCandidateSchema,
	parsePolicy: parseInvestmentReviewPolicy,
} = review;
export type InvestmentReviewOptions = DraftedReviewOptions<InvestmentPacketService>;

/** Decision builds the packet again from the current documents, and refuses any other work. */
export class InvestmentReviewWorkflow extends DraftedReviewWorkflow<ReturnType<typeof review.payload>> {
	constructor(directory: string, options: InvestmentReviewOptions) {
		super(directory, options, review, async ({ taskRef, payload, revision, who }) => {
			const { version, summary, observations } = payload;
			try {
				return await options.service.draft(taskRef, { version, summary, observations }, revision, who);
			} catch (error) {
				// A changed quote or question is not a wrong argument here: the submission is not what Decision drafted.
				if (error instanceof z.ZodError || error instanceof InvestmentPacketError)
					throw new ReviewError("source_fidelity_mismatch");
				throw error;
			}
		});
	}
}
