import {
	type DraftedReviewOptions,
	DraftedReviewWorkflow,
	draftedReview,
	ReviewError,
	type ReviewPrincipal,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { QAError } from "./qa-error.js";
import type { QAService } from "./qa-service.js";

const review = draftedReview({
	id: "qa",
	operation: "record_disposition",
	// The stored disposition is private and can be undone, so the owner may let a policy approve it (ADR 0005).
	// Change data, lower a rule, certify or release: none of this is an operation of this server.
	consequence: "private-record",
	// An exception waives a defect, and a critical defect or a rule that did not run is what the data owner has to see.
	asksPerson: ({ proposal, observedReport }) =>
		proposal.action === "accept_exception" ||
		observedReport.results.some(
			({ status, severity }) =>
				status === "UNTESTED" || status === "ERROR" || (status === "FAIL" && severity === "critical"),
		),
	destination: "private-qa-dispositions",
	humanScope: "qa:human-review",
	employeeScopes: ["qa:review", "qa:record"],
	packetVersion: "qa-review-0.1.0",
	payloadKey: "disposition", // Business packet field name, not a credential. gitleaks:allow
	payload: z.looseObject({
		proposal: z.looseObject({ action: z.string(), expiresAt: z.string() }),
		observedReport: z.looseObject({
			resultRef: z.unknown(),
			results: z.array(z.looseObject({ status: z.string(), severity: z.string() })),
		}),
	}),
	requestedDecision:
		"Review this exact bounded private disposition. Original QA failures remain unchanged; no source correction, certification or organizational release.",
});
export const {
	adapter: qaReviewAdapter,
	candidateSchema: qaCandidateSchema,
	parsePolicy: parseQAReviewPolicy,
} = review;

/** QA proposes the disposition again from the kept result and the current rules, and refuses any other. */
export class QADispositionWorkflow extends DraftedReviewWorkflow<ReturnType<typeof review.payload>> {
	/** When the right to review ends. Nobody can approve something that lasts longer. */
	private readonly ends: () => Promise<number>;
	constructor(
		directory: string,
		private readonly qa: DraftedReviewOptions<QAService>,
	) {
		const ends = async () => Date.parse(parseQAReviewPolicy(await qa.currentPolicy()).expiresAt);
		super(directory, qa, review, async ({ taskRef, payload, revision, who }) => {
			const { proposal, observedReport } = payload;
			if (Date.parse(proposal.expiresAt) > (await ends())) throw new ReviewError("disposition_denied");
			try {
				return await qa.service.draft(taskRef, { resultRef: observedReport.resultRef, proposal }, revision, who);
			} catch (error) {
				if (error instanceof z.ZodError) throw new ReviewError("source_fidelity_mismatch");
				if (error instanceof QAError) throw new ReviewError(error.code);
				throw error;
			}
		});
		this.ends = ends;
	}
	/** Propose what the employee wrote, for no longer than a review can approve. */
	async compose(taskRef: unknown, written: unknown, revision: unknown, who: ReviewPrincipal, signal?: AbortSignal) {
		return this.qa.service.compose(taskRef, written, revision, who, signal, await this.ends());
	}
}
