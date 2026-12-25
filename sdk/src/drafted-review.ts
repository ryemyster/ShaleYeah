/** The review of work that the server drafted itself. Every employee server has the same steps: a submission holds
 * the work, its context and the role's own part, all checks have to pass, and the server derives the work again
 * from the current sources and refuses any other. A role adds its names, its own part and how to draft. */
import type { WorkProduct } from "@shaleyeah/contracts";
import { z } from "zod";
import {
	bindsExactWork,
	type EmployeeReviewOptions,
	EmployeeReviewWorkflow,
	parseEmployeeReviewPolicy,
	ReviewError,
	type ReviewPolicy,
	type ReviewPrincipal,
	type ReviewRoleAdapter,
	type ReviewSourceSnapshot,
	recalledOwnFindings,
	reviewJson,
} from "./employee-review.js";
import { exactRefSchema } from "./task-sources.js";

const evaluation = z
	.object({
		...exactRefSchema.shape,
		result: z.string().min(1).max(128),
		failures: z.array(z.string().max(2048)).max(128),
	})
	.strict();
const allGates = ["no-blockers", "evidence-present", "eval-present"] as const;

type DerivedFields =
	"parseCandidate" | "payload" | "sourceId" | "validateCandidate" | "validateContext" | "asksPerson" | "consequence";

/** What a role says about its review. */
export interface DraftedReviewRole<Payload>
	extends Omit<ReviewRoleAdapter, DerivedFields>,
		Required<Pick<ReviewRoleAdapter, "consequence">> {
	/** The role's own part of a submission, stored under `payloadKey`. */
	payload: z.ZodType<Payload>;
	/** The source that a reviewer sees first. Without it, the first one of the work. */
	sourceId?: (payload: Payload) => string;
	/** Whether this work asks its reviewer to decide something. Then no policy covers it. */
	asksPerson?: (payload: Payload) => boolean;
}

/** The parts of a review that follow from the role's description. */
export function draftedReview<Payload>(role: DraftedReviewRole<Payload>) {
	const { payload: payloadSchema, sourceId, asksPerson, ...names } = role;
	const candidateSchema = z
		.object({
			work: z.unknown(),
			context: z.unknown(),
			evaluations: z.array(evaluation).max(32),
			[role.payloadKey]: payloadSchema,
		})
		.strict();
	const payload = (candidate: object): Payload => payloadSchema.parse(Reflect.get(candidate, role.payloadKey));
	const adapter: ReviewRoleAdapter = {
		...names,
		parseCandidate: (input) => candidateSchema.parse(input) as ReturnType<ReviewRoleAdapter["parseCandidate"]>,
		payload,
		sourceId: (candidate) =>
			sourceId ? sourceId(payload(candidate)) : ((candidate.work as WorkProduct).evidence[0]?.id ?? ""),
		asksPerson: asksPerson && ((stored) => asksPerson(payloadSchema.parse(stored))),
		validateContext: (context, work) => {
			// Skills and earlier turns may be part of the context. Its evidence and its draft must be exactly this work.
			if (!recalledOwnFindings(context, work) || !bindsExactWork(context, work))
				throw new ReviewError("context_binding_mismatch");
		},
	};
	/** An operator's policy chooses people, limits and times. It cannot leave out one of the checks. */
	const parsePolicy = (value: unknown): ReviewPolicy => {
		const policy = parseEmployeeReviewPolicy(value, adapter);
		const { requiredGates } = policy;
		if (requiredGates.length !== allGates.length || allGates.some((gate) => !requiredGates.includes(gate)))
			throw new ReviewError("required_gates");
		return policy;
	};
	return { adapter, candidateSchema, parsePolicy, payload };
}
export type DraftedReview<Payload> = ReturnType<typeof draftedReview<Payload>>;

/** Drafts the same work again: for this task, from what the role's part says, under the same revision. */
export type Redraft<Payload> = (request: {
	taskRef: z.infer<typeof exactRefSchema>;
	payload: Payload;
	revision: string;
	who: ReviewPrincipal;
}) => Promise<{ work: unknown }>;

/** Refuse a submission that is not exactly what the server drafts from the current sources. */
export function draftCheck<Payload>(
	{ adapter: { payloadKey }, payload }: DraftedReview<Payload>,
	redraft: Redraft<Payload>,
): NonNullable<ReviewRoleAdapter["validateCandidate"]> {
	return async (candidate, { task, requester }) => {
		const work = candidate.work as WorkProduct;
		const actual = await redraft({
			taskRef: { id: task.id, revision: task.revision },
			payload: payload(candidate),
			revision: work.artifact.revision,
			who: requester,
		});
		const same = (name: string) => reviewJson(Reflect.get(actual, name)) === reviewJson(Reflect.get(candidate, name));
		if (!same("work") || !same(payloadKey)) throw new ReviewError("source_fidelity_mismatch");
	};
}

/** The part of a role's service that the review uses. */
export interface DraftedReviewService {
	/** The exact source that the reviewer sees beside the work. */
	reviewSource: (id: string, who: ReviewPrincipal, signal?: AbortSignal) => Promise<ReviewSourceSnapshot>;
}
export type DraftedReviewOptions<Service extends DraftedReviewService> = Omit<EmployeeReviewOptions, "sources"> & {
	service: Service;
};

export class DraftedReviewWorkflow<Payload> extends EmployeeReviewWorkflow {
	constructor(
		directory: string,
		{ service, currentPolicy, ...options }: DraftedReviewOptions<DraftedReviewService>,
		review: DraftedReview<Payload>,
		redraft: Redraft<Payload>,
	) {
		super(
			directory,
			{
				...options,
				currentPolicy: async () => review.parsePolicy(await currentPolicy()),
				sources: {
					request: (id) => id,
					fetch: async (id, who, signal) => {
						if (typeof id !== "string") throw new ReviewError("source_unavailable");
						return service.reviewSource(id, who, signal);
					},
				},
			},
			{ ...review.adapter, validateCandidate: draftCheck(review, redraft) },
		);
	}
}
