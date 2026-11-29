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
import { ResearchPacketError, researchRefSchema } from "./research-packet.js";
import type { ResearchPacketService } from "./research-service.js";

export const researchCandidateSchema = z
	.object({
		work: z.unknown(),
		context: z.unknown(),
		research: z.record(z.string(), z.unknown()),
		evaluations: z
			.array(
				z
					.object({
						id: researchRefSchema.shape.id,
						revision: researchRefSchema.shape.revision,
						result: z.string().min(1).max(128),
						failures: z.array(z.string().max(2048)).max(128),
					})
					.strict(),
			)
			.max(32),
	})
	.strict();

export const researchReviewAdapter: ReviewRoleAdapter = {
	id: "research",
	operation: "record_research_packet",
	destination: "private-research-packets",
	humanScope: "research:human-review",
	employeeScopes: ["research:review", "research:record"],
	packetVersion: "research-review-0.1.0",
	payloadKey: "research",
	requestedDecision:
		"Inspect exact permitted source bytes, identities, publication/data/retrieval dates, quote spans, question coverage, duplicates, disagreements, work/context and installed qualification. Enrollment is operator-attested research review authority. Recording grants no investment, legal/reserves, professional, publication or shared-memory approval.",
	parseCandidate: (input) => researchCandidateSchema.parse(input),
	payload: (candidate) => researchCandidateSchema.parse(candidate).research,
	sourceId: (candidate) => (researchCandidateSchema.parse(candidate).work as WorkProduct).evidence[0]?.id ?? "",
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

export function parseResearchReviewPolicy(value: unknown) {
	const policy = parseEmployeeReviewPolicy(value, researchReviewAdapter);
	const required = ["no-blockers", "evidence-present", "eval-present"] as const;
	if (policy.requiredGates.length !== required.length || required.some((gate) => !policy.requiredGates.includes(gate)))
		throw new ReviewError("required_gates");
	return policy;
}
export type ResearchReviewOptions = Omit<EmployeeReviewOptions, "sources"> & { service: ResearchPacketService };

/** Shared durable review transitions; the role only binds canonical source facts and proposed observations. */
export class ResearchReviewWorkflow extends EmployeeReviewWorkflow {
	constructor(directory: string, options: ResearchReviewOptions) {
		super(
			directory,
			{
				...options,
				currentPolicy: async () => parseResearchReviewPolicy(await options.currentPolicy()),
				sources: {
					request: (id) => id,
					fetch: async (request, who, signal) => {
						if (typeof request !== "string") throw new ReviewError("source_unavailable");
						return options.service.reviewSource(request, who, signal);
					},
				},
			},
			{
				...researchReviewAdapter,
				validateCandidate: async (input, policy) => {
					const candidate = researchCandidateSchema.parse(input),
						work = candidate.work as WorkProduct;
					const proposal = {
						version: candidate.research.version,
						summary: candidate.research.summary,
						findings: (candidate.research.findings as unknown[]).map((finding: unknown) => {
							const { status: _status, ...value } = finding as Record<string, unknown>;
							return value;
						}),
						interpretation: candidate.research.interpretation,
					};
					let actual: Awaited<ReturnType<ResearchPacketService["draft"]>>;
					try {
						actual = await options.service.draft(
							{ id: policy.task.id, revision: policy.task.revision },
							proposal,
							work.artifact.revision,
							policy.requester,
						);
					} catch (error) {
						if (error instanceof z.ZodError || error instanceof ResearchPacketError)
							throw new ReviewError("source_fidelity_mismatch");
						throw error;
					}
					if (
						reviewJson(actual.work) !== reviewJson(work) ||
						reviewJson(actual.research) !== reviewJson(candidate.research)
					)
						throw new ReviewError("source_fidelity_mismatch");
				},
			},
		);
	}
}
