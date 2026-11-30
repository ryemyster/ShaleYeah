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
import { InfrastructurePacketError, infrastructureRefSchema } from "./infrastructure-packet.js";
import type { InfrastructurePacketService } from "./infrastructure-service.js";

export const infrastructureCandidateSchema = z
	.object({
		work: z.unknown(),
		context: z.unknown(),
		infrastructure: z.record(z.string(), z.unknown()),
		evaluations: z
			.array(
				z
					.object({
						id: infrastructureRefSchema.shape.id,
						revision: infrastructureRefSchema.shape.revision,
						result: z.string().min(1).max(128),
						failures: z.array(z.string().max(2048)).max(128),
					})
					.strict(),
			)
			.max(32),
	})
	.strict();

export const infrastructureReviewAdapter: ReviewRoleAdapter = {
	id: "infrastructure",
	operation: "record_infrastructure_packet",
	destination: "private-infrastructure-packets",
	humanScope: "infrastructure:human-review",
	employeeScopes: ["infrastructure:review", "infrastructure:record"],
	packetVersion: "infrastructure-review-0.1.0",
	payloadKey: "infrastructure",
	requestedDecision:
		"Inspect exact project/plan/source revisions, declared peak streams and units, available versus rated capacities, CRS/extent/layer coverage, quoted scope/currency/rounding, known conflicts, original citations and work/context/installed qualification. Enrollment is operator-attested private planning review authority. Private recording grants no final route/layout, field/construction, procurement/capex, ROW/commercial, permit/safety/legal, publication, shared-memory or professional authority.",
	parseCandidate: (input) => infrastructureCandidateSchema.parse(input),
	payload: (candidate) => infrastructureCandidateSchema.parse(candidate).infrastructure,
	sourceId: (candidate) => (infrastructureCandidateSchema.parse(candidate).work as WorkProduct).evidence[0]?.id ?? "",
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

export function parseInfrastructureReviewPolicy(value: unknown) {
	const policy = parseEmployeeReviewPolicy(value, infrastructureReviewAdapter);
	const required = ["no-blockers", "evidence-present", "eval-present"] as const;
	if (policy.requiredGates.length !== required.length || required.some((gate) => !policy.requiredGates.includes(gate)))
		throw new ReviewError("required_gates");
	return policy;
}
export type InfrastructureReviewOptions = Omit<EmployeeReviewOptions, "sources"> & {
	service: InfrastructurePacketService;
};

/** Shared durable review transitions; the role only binds canonical source facts and proposed observations. */
export class InfrastructureReviewWorkflow extends EmployeeReviewWorkflow {
	constructor(directory: string, options: InfrastructureReviewOptions) {
		super(
			directory,
			{
				...options,
				currentPolicy: async () => parseInfrastructureReviewPolicy(await options.currentPolicy()),
				sources: {
					request: (id) => id,
					fetch: async (request, who, signal) => {
						if (typeof request !== "string") throw new ReviewError("source_unavailable");
						return options.service.reviewSource(request, who, signal);
					},
				},
			},
			{
				...infrastructureReviewAdapter,
				validateCandidate: async (input, policy) => {
					const candidate = infrastructureCandidateSchema.parse(input),
						work = candidate.work as WorkProduct;
					const proposal = {
						version: candidate.infrastructure.version,
						summary: candidate.infrastructure.summary,
						observations: candidate.infrastructure.observations,
					};
					let actual: Awaited<ReturnType<InfrastructurePacketService["draft"]>>;
					try {
						actual = await options.service.draft(
							{ id: policy.task.id, revision: policy.task.revision },
							proposal,
							work.artifact.revision,
							policy.requester,
						);
					} catch (error) {
						if (error instanceof z.ZodError || error instanceof InfrastructurePacketError)
							throw new ReviewError("source_fidelity_mismatch");
						throw error;
					}
					if (
						reviewJson(actual.work) !== reviewJson(work) ||
						reviewJson(actual.infrastructure) !== reviewJson(candidate.infrastructure)
					)
						throw new ReviewError("source_fidelity_mismatch");
				},
			},
		);
	}
}
