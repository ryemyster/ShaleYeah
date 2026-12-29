import { type DraftedReviewOptions, DraftedReviewWorkflow, draftedReview, ReviewError } from "@shaleyeah/sdk";
import { z } from "zod";
import { DevelopmentPacketError } from "./development-packet.js";
import type { DevelopmentPacketService } from "./development-service.js";

const review = draftedReview({
	id: "development",
	operation: "record_development_packet",
	// The stored packet is private and can be undone, so the owner may let a policy approve it (ADR 0005).
	// Adopt a plan, sanction a project, fund it, commit a vendor or start field work: none of this is an operation of this server.
	consequence: "private-record",
	// An exception or a question asks the reviewer to decide something. A policy cannot.
	asksPerson: ({ observations }) => observations.some(({ kind }) => kind !== "observation"),
	destination: "private-development-packets",
	humanScope: "development:human-review",
	employeeScopes: ["development:review", "development:record"],
	packetVersion: "development-review-0.1.0",
	payloadKey: "development",
	payload: z.looseObject({ observations: z.array(z.looseObject({ kind: z.string() })) }),
	requestedDecision:
		"Inspect exact project/plan, inventory and upstream forecast/cost revisions; supplied activities, priorities, dependency graph, calendars, quoted scope and rounding; reported schedule, budget, safety and quality; exceptions, observations, work/context and installed qualification. Enrollment is operator-attested asset-owner review authority. Recording this private analysis grants no adopted FDP, AFE/funding, FID/sanction, vendor commitment, drilling/facility execution, regulatory submission or professional acceptance.",
});
export const {
	adapter: developmentReviewAdapter,
	candidateSchema: developmentCandidateSchema,
	parsePolicy: parseDevelopmentReviewPolicy,
} = review;
export type DevelopmentReviewOptions = DraftedReviewOptions<DevelopmentPacketService>;

/** Development builds the packet again from the current documents, and refuses any other work. */
export class DevelopmentReviewWorkflow extends DraftedReviewWorkflow<ReturnType<typeof review.payload>> {
	constructor(directory: string, options: DevelopmentReviewOptions) {
		super(directory, options, review, async ({ taskRef, payload, revision, who }) => {
			const { version, summary, observations } = payload;
			try {
				return await options.service.draft(taskRef, { version, summary, observations }, revision, who);
			} catch (error) {
				// A changed quote or question is not a wrong argument here: the submission is not what Development drafted.
				if (error instanceof z.ZodError || error instanceof DevelopmentPacketError)
					throw new ReviewError("source_fidelity_mismatch");
				throw error;
			}
		});
	}
}
