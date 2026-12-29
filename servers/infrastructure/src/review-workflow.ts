import { type DraftedReviewOptions, DraftedReviewWorkflow, draftedReview, ReviewError } from "@shaleyeah/sdk";
import { z } from "zod";
import { InfrastructurePacketError } from "./infrastructure-packet.js";
import type { InfrastructurePacketService } from "./infrastructure-service.js";

const review = draftedReview({
	id: "infrastructure",
	operation: "record_infrastructure_packet",
	// The stored packet is private and can be undone, so the owner may let a policy approve it (ADR 0005).
	// Approve a route or a layout, build, buy, contract or file for a permit: none of this is an operation of this server.
	consequence: "private-record",
	// A requirement that is still under review, blocked or unknown is a person's decision. A policy cannot take it.
	asksPerson: ({ options }) =>
		options.some(({ requirements }) => requirements.some(({ status }) => status !== "supplied-condition")),
	destination: "private-infrastructure-packets",
	humanScope: "infrastructure:human-review",
	employeeScopes: ["infrastructure:review", "infrastructure:record"],
	packetVersion: "infrastructure-review-0.1.0",
	payloadKey: "infrastructure",
	payload: z.looseObject({
		options: z.array(z.looseObject({ requirements: z.array(z.looseObject({ status: z.string() })) })),
	}),
	requestedDecision:
		"Inspect exact project/plan/source revisions, declared peak streams and units, available versus rated capacities, CRS/extent/layer coverage, quoted scope/currency/rounding, known conflicts, original citations and work/context/installed qualification. Enrollment is operator-attested private planning review authority. Private recording grants no final route/layout, field/construction, procurement/capex, ROW/commercial, permit/safety/legal, publication, shared-memory or professional authority.",
});
export const {
	adapter: infrastructureReviewAdapter,
	candidateSchema: infrastructureCandidateSchema,
	parsePolicy: parseInfrastructureReviewPolicy,
} = review;
export type InfrastructureReviewOptions = DraftedReviewOptions<InfrastructurePacketService>;

/** Infrastructure builds the packet again from the current documents, and refuses any other work. */
export class InfrastructureReviewWorkflow extends DraftedReviewWorkflow<ReturnType<typeof review.payload>> {
	constructor(directory: string, options: InfrastructureReviewOptions) {
		super(directory, options, review, async ({ taskRef, payload, revision, who }) => {
			const { version, summary, observations } = payload;
			try {
				return await options.service.draft(taskRef, { version, summary, observations }, revision, who);
			} catch (error) {
				// A changed quote or question is not a wrong argument here: the submission is not what Infrastructure drafted.
				if (error instanceof z.ZodError || error instanceof InfrastructurePacketError)
					throw new ReviewError("source_fidelity_mismatch");
				throw error;
			}
		});
	}
}
