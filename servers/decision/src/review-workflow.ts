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
import { InvestmentPacketError, investmentRefSchema } from "./investment-packet.js";
import type { InvestmentPacketService } from "./investment-service.js";

export const investmentCandidateSchema = z
	.object({
		work: z.unknown(),
		context: z.unknown(),
		investment: z.record(z.string(), z.unknown()),
		evaluations: z
			.array(
				z
					.object({
						id: investmentRefSchema.shape.id,
						revision: investmentRefSchema.shape.revision,
						result: z.string().min(1).max(128),
						failures: z.array(z.string().max(2048)).max(128),
					})
					.strict(),
			)
			.max(32),
	})
	.strict();

export const investmentReviewAdapter: ReviewRoleAdapter = {
	id: "investment",
	operation: "record_investment_packet",
	destination: "private-investment-packets",
	humanScope: "investment:human-review",
	employeeScopes: ["investment:review", "investment:record"],
	packetVersion: "investment-review-0.1.0",
	payloadKey: "investment",
	requestedDecision:
		"Inspect exact case/source/mandate revisions, original specialist work/request/decision and enrolled reviewer policies, matching numerical currencies/units/periods/bases, bid/spend/funding and portfolio comparisons, original dissent/conflicts/limits, citations and work/context/installed qualification. Enrollment is operator-attested private advisory review authority only. Private recording grants no investment/capital approval, binding bid/transaction, professional/legal/fiduciary conclusion, disclosure, publication or shared-memory authority.",
	parseCandidate: (input) => investmentCandidateSchema.parse(input),
	payload: (candidate) => investmentCandidateSchema.parse(candidate).investment,
	sourceId: (candidate) => (investmentCandidateSchema.parse(candidate).work as WorkProduct).evidence[0]?.id ?? "",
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

export function parseInvestmentReviewPolicy(value: unknown) {
	const policy = parseEmployeeReviewPolicy(value, investmentReviewAdapter);
	const required = ["no-blockers", "evidence-present", "eval-present"] as const;
	if (policy.requiredGates.length !== required.length || required.some((gate) => !policy.requiredGates.includes(gate)))
		throw new ReviewError("required_gates");
	return policy;
}
export type InvestmentReviewOptions = Omit<EmployeeReviewOptions, "sources"> & {
	service: InvestmentPacketService;
};

/** Shared durable review transitions; the role only binds canonical source facts and proposed observations. */
export class InvestmentReviewWorkflow extends EmployeeReviewWorkflow {
	constructor(directory: string, options: InvestmentReviewOptions) {
		super(
			directory,
			{
				...options,
				currentPolicy: async () => parseInvestmentReviewPolicy(await options.currentPolicy()),
				sources: {
					request: (id) => id,
					fetch: async (request, who, signal) => {
						if (typeof request !== "string") throw new ReviewError("source_unavailable");
						return options.service.reviewSource(request, who, signal);
					},
				},
			},
			{
				...investmentReviewAdapter,
				validateCandidate: async (input, policy) => {
					const candidate = investmentCandidateSchema.parse(input),
						work = candidate.work as WorkProduct;
					const proposal = {
						version: candidate.investment.version,
						summary: candidate.investment.summary,
						observations: candidate.investment.observations,
					};
					let actual: Awaited<ReturnType<InvestmentPacketService["draft"]>>;
					try {
						actual = await options.service.draft(
							{ id: policy.task.id, revision: policy.task.revision },
							proposal,
							work.artifact.revision,
							policy.requester,
						);
					} catch (error) {
						if (error instanceof z.ZodError || error instanceof InvestmentPacketError)
							throw new ReviewError("source_fidelity_mismatch");
						throw error;
					}
					if (
						reviewJson(actual.work) !== reviewJson(work) ||
						reviewJson(actual.investment) !== reviewJson(candidate.investment)
					)
						throw new ReviewError("source_fidelity_mismatch");
				},
			},
		);
	}
}
