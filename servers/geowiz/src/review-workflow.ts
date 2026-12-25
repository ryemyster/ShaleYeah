import type { WorkProduct } from "@shaleyeah/contracts";
import {
	bindsExactWork,
	type EmployeeReviewOptions,
	EmployeeReviewWorkflow,
	exactRefSchema,
	parseEmployeeReviewPolicy,
	ReviewError,
	type ReviewRoleAdapter,
	recalledOwnFindings,
	reviewJson,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { findingSchema, type GeologyService } from "./geology-service.js";

export const reviewCandidateSchema = z
	.object({
		work: z.unknown(),
		context: z.unknown(),
		evaluations: z
			.array(
				z
					.object({
						...exactRefSchema.shape,
						result: z.string().min(1).max(128),
						failures: z.array(z.string().min(1).max(2048)).max(128),
					})
					.strict(),
			)
			.max(32),
		finding: findingSchema,
	})
	.strict();

export const geowizReviewAdapter: ReviewRoleAdapter = {
	id: "geowiz",
	operation: "save_finding",
	destination: "private-reviewed-findings",
	humanScope: "geowiz:human-review",
	// A stored finding is private, commits nothing and can be undone, so the owner may let a policy approve it (ADR 0005).
	consequence: "private-record",
	employeeScopes: ["geowiz:review", "geowiz:save"],
	packetVersion: "geowiz-review-0.2.0",
	payloadKey: "finding",
	requestedDecision:
		"Save the exact reviewed draft finding to private-reviewed-findings; no external commitment or shared promotion",
	parseCandidate: (input) => reviewCandidateSchema.parse(input),
	payload: (candidate) => reviewCandidateSchema.parse(candidate).finding,
	sourceId: (candidate) => reviewCandidateSchema.parse(candidate).finding.dataSource,
	validateContext: (context, work) => {
		// Skills and earlier turns may be part of the context. Its evidence and its draft must be exactly this work.
		if (!recalledOwnFindings(context, work) || !bindsExactWork(context, work))
			throw new ReviewError("context_binding_mismatch");
	},
};
export const parseReviewPolicy = (value: unknown) => parseEmployeeReviewPolicy(value, geowizReviewAdapter);
export type GeologyReviewOptions = Omit<EmployeeReviewOptions, "sources"> & { service: GeologyService };

/** The shared review owns the steps. Geowiz derives the work again from the current sources, and refuses any other. */
export class ReviewWorkflow extends EmployeeReviewWorkflow {
	constructor(directory: string, options: GeologyReviewOptions) {
		const { service } = options;
		super(
			directory,
			{
				...options,
				sources: {
					request: (id) => id,
					fetch: async (request, who, signal) => {
						if (typeof request !== "string") throw new ReviewError("source_unavailable");
						return service.reviewSource(request, who, signal);
					},
				},
			},
			{
				...geowizReviewAdapter,
				validateCandidate: async (input, { task, requester }) => {
					const { finding } = reviewCandidateSchema.parse(input);
					const work = input.work as WorkProduct;
					const { id, revision } = task;
					const actual = await service.draft({ id, revision }, finding, work.artifact.revision, requester);
					if (reviewJson(actual.work) !== reviewJson(work)) throw new ReviewError("source_fidelity_mismatch");
				},
			},
		);
	}
}
