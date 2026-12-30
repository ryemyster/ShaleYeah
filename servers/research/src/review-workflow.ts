import { type DraftedReviewOptions, DraftedReviewWorkflow, draftedReview, ReviewError } from "@shaleyeah/sdk";
import { z } from "zod";
import { ResearchPacketError } from "./research-packet.js";
import type { ResearchPacketService } from "./research-service.js";

const review = draftedReview({
	id: "research",
	operation: "record_research_packet",
	// The stored packet is private and can be undone, so the owner may let a policy approve it (ADR 0005).
	// Approve another specialist's conclusion, publish or advise: none of this is an operation of this server.
	consequence: "private-record",
	// Sources that disagree, a gap in the coverage and the employee's own reading are what the research owner judges.
	asksPerson: ({ disagreements, coverageGaps, interpretation }) =>
		disagreements.length > 0 || coverageGaps.length > 0 || interpretation !== null,
	destination: "private-research-packets",
	humanScope: "research:human-review",
	employeeScopes: ["research:review", "research:record"],
	packetVersion: "research-review-0.1.0",
	payloadKey: "research",
	payload: z.looseObject({
		disagreements: z.array(z.unknown()),
		coverageGaps: z.array(z.unknown()),
		interpretation: z.unknown(),
		findings: z.array(z.looseObject({ status: z.literal("source_reported") })),
	}),
	requestedDecision:
		"Inspect exact permitted source bytes, identities, publication/data/retrieval dates, quote spans, question coverage, duplicates, disagreements, work/context and installed qualification. Enrollment is operator-attested research review authority. Recording grants no investment, legal/reserves, professional, publication or shared-memory approval.",
});
export const {
	adapter: researchReviewAdapter,
	candidateSchema: researchCandidateSchema,
	parsePolicy: parseResearchReviewPolicy,
} = review;

/** Research builds the packet again from the current documents, and refuses any other work. */
export class ResearchReviewWorkflow extends DraftedReviewWorkflow<ReturnType<typeof review.payload>> {
	constructor(directory: string, options: DraftedReviewOptions<ResearchPacketService>) {
		super(directory, options, review, async ({ taskRef, payload, revision, who }) => {
			// Only the proposed words are taken over, and not what they claim to cover or to be allowed.
			const { version, summary, interpretation } = payload;
			const findings = payload.findings.map(({ status: _status, ...finding }) => finding);
			try {
				return await options.service.draft(taskRef, { version, summary, findings, interpretation }, revision, who);
			} catch (error) {
				// A changed quote or question is not a wrong argument here: the submission is not what Research drafted.
				if (error instanceof z.ZodError || error instanceof ResearchPacketError)
					throw new ReviewError("source_fidelity_mismatch");
				throw error;
			}
		});
	}
}
