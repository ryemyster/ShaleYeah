import { type DraftedReviewOptions, DraftedReviewWorkflow, draftedReview, ReviewError } from "@shaleyeah/sdk";
import { z } from "zod";
import { TitlePacketError } from "./title-packet.js";
import type { TitlePacketService } from "./title-service.js";

const review = draftedReview({
	id: "title",
	operation: "record_title_packet",
	// The stored packet is private and can be undone, so the owner may let a policy approve it (ADR 0005).
	// Clear a title, give a legal opinion, cure, file, transfer or accept a lease: none of this is an operation of this server.
	consequence: "private-record",
	// An exception or a question asks the reviewer to decide something. A policy cannot.
	asksPerson: ({ observations }) => observations.some(({ kind }) => ["exception", "question"].includes(kind)),
	destination: "private-title-packets",
	humanScope: "title:human-review",
	employeeScopes: ["title:review", "title:record"],
	packetVersion: "title-review-0.1.0",
	payloadKey: "title",
	payload: z.looseObject({ observations: z.array(z.looseObject({ kind: z.string() })) }),
	requestedDecision:
		"Inspect the exact tract, instrument revisions, source text, declared opening holdings/order/depth, share and burden bases, unresolved exceptions, proposed observations, work/context and installed qualification before recording this private packet. Enrollment is operator-attested title review authority. This record grants no title clearance, marketability certification, legal opinion, curative execution, filing, external transfer, lease acceptance or capital authority.",
});
export const {
	adapter: titleReviewAdapter,
	candidateSchema: titleCandidateSchema,
	parsePolicy: parseTitleReviewPolicy,
} = review;

/** Title builds the packet again from the current instruments, and refuses any other work. */
export class TitleReviewWorkflow extends DraftedReviewWorkflow<ReturnType<typeof review.payload>> {
	constructor(directory: string, options: DraftedReviewOptions<TitlePacketService>) {
		super(directory, options, review, async ({ taskRef, payload, revision, who }) => {
			const { version, title, observations } = payload;
			try {
				return await options.service.draft(taskRef, { version, title, observations }, revision, who);
			} catch (error) {
				// A changed quote or question is not a wrong argument here: the submission is not what Title drafted.
				if (error instanceof z.ZodError || error instanceof TitlePacketError)
					throw new ReviewError("source_fidelity_mismatch");
				throw error;
			}
		});
	}
}
