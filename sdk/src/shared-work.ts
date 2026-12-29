/** Approved work that a reviewer gives to one other employee, such as the Reporter. It holds the work product, its
 * task and the decision about it, and neither the sources behind it nor the role's own part. */
import { createHash } from "node:crypto";
import {
	type ReviewDecision,
	type ReviewRequest,
	type TaskAssignment,
	validateContract,
	type WorkProduct,
} from "@shaleyeah/contracts";
import { z } from "zod";
import { reviewJson } from "./employee-review.js";
import { exactRefSchema } from "./task-sources.js";

const { id } = exactRefSchema.shape;
const envelope = z
	.object({
		version: z.literal("0.1.0"),
		kind: z.literal("shared-work"),
		/** The only employee that may use it. */
		recipient: z.object({ customerId: id, employeeId: id }).strict(),
		sharedAt: z.iso.datetime({ offset: true }),
		/** Whether a person looked at the work, or only an approval policy of the owner. */
		approvedBy: z.enum(["person", "policy"]),
		/** Finds a value that was edited afterwards. It is no signature: whoever can write the file can change both. */
		workSha256: z.string().regex(/^[a-f0-9]{64}$/),
		task: z.unknown(),
		work: z.unknown(),
		request: z.unknown(),
		decision: z.unknown(),
	})
	.strict();
export interface SharedWork extends Omit<z.infer<typeof envelope>, "task" | "work" | "request" | "decision"> {
	task: TaskAssignment;
	work: WorkProduct;
	request: ReviewRequest;
	decision: ReviewDecision;
}
export const workSha256 = (work: unknown) => createHash("sha256").update(reviewJson(work)).digest("hex");
const equal = (left: unknown, right: unknown) => reviewJson(left) === reviewJson(right);
const refOf = ({ id, revision }: { id: string; revision: string }) => ({ id, revision });

/** The task, the request, the decision and the work belong together, and the decision approves exactly this revision. */
function belongTogether({ task, work, request, decision, workSha256: stated }: SharedWork): boolean {
	return (
		stated === workSha256(work) &&
		decision.decision === "approve" &&
		work.status === "final" &&
		work.review.status === "approved" &&
		equal(work.review.decisionRefs, [refOf(decision)]) &&
		[work, request, decision].every(({ scope, taskRevision }) =>
			equal([scope, taskRevision], [task.scope, task.revision]),
		) &&
		[request, decision].every(({ productRef }) => equal(productRef, work.artifact)) &&
		equal(decision.requestRef, refOf(request)) &&
		equal(decision.reviewer.authorityPolicy, request.reviewerPolicy)
	);
}

/** Read shared work, and refuse any that is not exactly what a reviewer approved. */
export function parseSharedWork(value: unknown, refuse: (code: string) => Error): SharedWork {
	const read = envelope.safeParse(value);
	if (!read.success) throw refuse("invalid_shared_work");
	const { task, work, request, decision } = read.data;
	const kinds = ["task-assignment", "work-product", "review-request", "review-decision"];
	try {
		const records = [task, work, request, decision].map((record) => validateContract(record).kind);
		if (!equal(records, kinds)) throw refuse("invalid_shared_work");
	} catch {
		throw refuse("invalid_shared_work");
	}
	const shared = read.data as SharedWork;
	if (!belongTogether(shared)) throw refuse("approval_required");
	return shared;
}
