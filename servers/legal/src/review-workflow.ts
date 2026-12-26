import { type DraftedReviewOptions, DraftedReviewWorkflow, draftedReview, ReviewError } from "@shaleyeah/sdk";
import { z } from "zod";
import { LegalMemoError } from "./legal-memo.js";
import type { LegalMemoService } from "./legal-service.js";

const review = draftedReview({
	id: "legal",
	operation: "record_legal_memo",
	// The stored memo is private and can be undone, so the owner may let a policy approve it (ADR 0005).
	// Give legal clearance or advice, sign, file, waive, settle, or approve or change a contract: none of this is an operation of this server.
	consequence: "private-record",
	// A question or a conflict asks the reviewer to decide something. A policy cannot.
	asksPerson: ({ issues }) => issues.some(({ kind }) => ["question", "conflict"].includes(kind)),
	destination: "private-legal-memos",
	humanScope: "legal:human-review",
	employeeScopes: ["legal:review", "legal:record"],
	packetVersion: "legal-review-0.1.0",
	payloadKey: "legal",
	payload: z.looseObject({ issues: z.array(z.looseObject({ kind: z.string() })) }),
	requestedDecision:
		"Review the exact questions, source provisions/revisions, declared jurisdiction/territory/activity and legal as-of date, exceptions, conflicts, proposed analysis, work, context and evaluations before recording this private advisory memo. Enrollment is operator-attested legal review authority. This record grants no legal clearance, professional certification, signature, waiver, filing, settlement or capital authority.",
});
export const {
	adapter: legalReviewAdapter,
	candidateSchema: legalCandidateSchema,
	parsePolicy: parseLegalReviewPolicy,
} = review;

/** Legal builds the memo again from the current documents, and refuses any other work. */
export class LegalReviewWorkflow extends DraftedReviewWorkflow<ReturnType<typeof review.payload>> {
	constructor(directory: string, options: DraftedReviewOptions<LegalMemoService>) {
		super(directory, options, review, async ({ taskRef, payload, revision, who }) => {
			// Only the proposed interpretation is taken over, and not what it claims to apply or to be allowed.
			const { version, title, issues } = payload;
			try {
				return await options.service.draft(taskRef, { version, title, issues }, revision, who);
			} catch (error) {
				// A changed quote or question is not a wrong argument here: the submission is not what Legal drafted.
				if (error instanceof z.ZodError || error instanceof LegalMemoError)
					throw new ReviewError("source_fidelity_mismatch");
				throw error;
			}
		});
	}
}
