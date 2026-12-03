import type { WorkProduct } from "@shaleyeah/contracts";
import {
	type EmployeeReviewOptions,
	EmployeeReviewWorkflow,
	parseEmployeeReviewPolicy,
	ReviewError,
	type ReviewRoleAdapter,
	reviewJson,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { DevelopmentPacketError, developmentRefSchema } from "./development-packet.js";
import type { DevelopmentPacketService } from "./development-service.js";

export const developmentCandidateSchema = z
	.object({
		work: z.unknown(),
		context: z.unknown(),
		development: z.record(z.string(), z.unknown()),
		evaluations: z
			.array(
				z
					.object({
						id: developmentRefSchema.shape.id,
						revision: developmentRefSchema.shape.revision,
						result: z.string().min(1).max(128),
						failures: z.array(z.string().max(2048)).max(128),
					})
					.strict(),
			)
			.max(32),
	})
	.strict();

export const developmentReviewAdapter: ReviewRoleAdapter = {
	id: "development",
	operation: "record_development_packet",
	destination: "private-development-packets",
	humanScope: "development:human-review",
	employeeScopes: ["development:review", "development:record"],
	packetVersion: "development-review-0.1.0",
	payloadKey: "development",
	requestedDecision:
		"Inspect exact project/plan, inventory and upstream forecast/cost revisions; supplied activities, priorities, dependency graph, calendars, quoted scope and rounding; reported schedule, budget, safety and quality; exceptions, observations, work/context and installed qualification. Enrollment is operator-attested asset-owner review authority. Recording this private analysis grants no adopted FDP, AFE/funding, FID/sanction, vendor commitment, drilling/facility execution, regulatory submission or professional acceptance.",
	parseCandidate: (input) => developmentCandidateSchema.parse(input),
	payload: (candidate) => developmentCandidateSchema.parse(candidate).development,
	sourceId: (candidate) => (developmentCandidateSchema.parse(candidate).work as WorkProduct).evidence[0]?.id ?? "",
	validateContext: (context, work) => {
		const ordered = (values: unknown[]) => reviewJson(values.map(reviewJson).sort());
		if (
			context.sharedKnowledge.length ||
			new Set(context.selectedEvidence.map((item) => item.id)).size !== context.selectedEvidence.length ||
			ordered(context.selectedEvidence) !== ordered(work.evidence) ||
			context.workingArtifactRefs.length !== 1 ||
			reviewJson(context.workingArtifactRefs[0]) !== reviewJson(work.artifact)
		)
			throw new ReviewError("context_binding_mismatch");
	},
};

export function parseDevelopmentReviewPolicy(value: unknown) {
	const policy = parseEmployeeReviewPolicy(value, developmentReviewAdapter);
	const required = ["no-blockers", "evidence-present", "eval-present"] as const;
	if (policy.requiredGates.length !== required.length || required.some((gate) => !policy.requiredGates.includes(gate)))
		throw new ReviewError("required_gates");
	return policy;
}
export type DevelopmentReviewOptions = Omit<EmployeeReviewOptions, "sources"> & { service: DevelopmentPacketService };

/** Shared durable review transitions; the role only binds canonical source facts and proposed observations. */
export class DevelopmentReviewWorkflow extends EmployeeReviewWorkflow {
	constructor(directory: string, options: DevelopmentReviewOptions) {
		super(
			directory,
			{
				...options,
				currentPolicy: async () => parseDevelopmentReviewPolicy(await options.currentPolicy()),
				sources: {
					request: (id) => id,
					fetch: async (request, who, signal) => {
						if (typeof request !== "string") throw new ReviewError("source_unavailable");
						return options.service.reviewSource(request, who, signal);
					},
				},
			},
			{
				...developmentReviewAdapter,
				validateCandidate: async (input, policy) => {
					const candidate = developmentCandidateSchema.parse(input),
						work = candidate.work as WorkProduct;
					const proposal = {
						version: candidate.development.version,
						summary: candidate.development.summary,
						observations: candidate.development.observations,
					};
					let actual: Awaited<ReturnType<DevelopmentPacketService["draft"]>>;
					try {
						actual = await options.service.draft(
							{ id: policy.task.id, revision: policy.task.revision },
							proposal,
							work.artifact.revision,
							policy.requester,
						);
					} catch (error) {
						if (error instanceof z.ZodError || error instanceof DevelopmentPacketError)
							throw new ReviewError("source_fidelity_mismatch");
						throw error;
					}
					if (
						reviewJson(actual.work) !== reviewJson(work) ||
						reviewJson(actual.development) !== reviewJson(candidate.development)
					)
						throw new ReviewError("source_fidelity_mismatch");
				},
			},
		);
	}
}
