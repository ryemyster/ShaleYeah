import { type DraftedReviewOptions, DraftedReviewWorkflow, draftedReview, ReviewError } from "@shaleyeah/sdk";
import { z } from "zod";
import { DrillingPacketError } from "./drilling-packet.js";
import type { DrillingPacketService } from "./drilling-service.js";

const review = draftedReview({
	id: "drilling",
	operation: "record_drilling_packet",
	// The stored packet is private and can be undone, so the owner may let a policy approve it (ADR 0005).
	// Spud, change a mud weight, sign an authority for expenditure or control a well: none of this is an operation of this server.
	consequence: "private-record",
	// An exception or a question asks the reviewer to decide something. A policy cannot.
	asksPerson: ({ observations }) => observations.some(({ kind }) => kind !== "observation"),
	destination: "private-drilling-packets",
	humanScope: "drilling:human-review",
	employeeScopes: ["drilling:review", "drilling:record"],
	packetVersion: "drilling-review-0.1.0",
	payloadKey: "drilling",
	payload: z.looseObject({ observations: z.array(z.looseObject({ kind: z.string() })) }),
	requestedDecision:
		"Inspect exact well/design/evidence revisions, MD/TVD/datum and units, supplied casing/mud/completion references, quoted scope, schedule basis, hazards and offset applicability, exceptions, proposed observations, work/context and installed qualification before recording this private packet. Enrollment is operator-attested engineer review authority. No spud, AFE/capital commitment, field operations, well-control, safety certification or professional engineering acceptance is granted.",
});
export const {
	adapter: drillingReviewAdapter,
	candidateSchema: drillingCandidateSchema,
	parsePolicy: parseDrillingReviewPolicy,
} = review;
export type DrillingReviewOptions = DraftedReviewOptions<DrillingPacketService>;

/** Drilling builds the packet again from the current documents, and refuses any other work. */
export class DrillingReviewWorkflow extends DraftedReviewWorkflow<ReturnType<typeof review.payload>> {
	constructor(directory: string, options: DrillingReviewOptions) {
		super(directory, options, review, async ({ taskRef, payload, revision, who }) => {
			const { version, summary, observations } = payload;
			try {
				return await options.service.draft(taskRef, { version, summary, observations }, revision, who);
			} catch (error) {
				// A changed quote or question is not a wrong argument here: the submission is not what Drilling drafted.
				if (error instanceof z.ZodError || error instanceof DrillingPacketError)
					throw new ReviewError("source_fidelity_mismatch");
				throw error;
			}
		});
	}
}
