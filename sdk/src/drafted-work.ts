/** The frame around work that a server drafts: which task it belongs to, what it rests on and that nobody has
 * reviewed it. A server adds what it found. */
import { createHash } from "node:crypto";
import { type TaskAssignment, validateContract, type WorkProduct } from "@shaleyeah/contracts";
import { reviewJson } from "./employee-review.js";

/** What the server found. The contract checks every part of it below. */
interface Content {
	findings: readonly unknown[];
	assumptions: readonly unknown[];
	uncertainty: string;
	confidence?: number;
	blockers: readonly unknown[];
}

/** One value for each customer, asset, task and employee, so that a new revision stays the same piece of work. */
export const workIdentity = ({ scope }: Pick<TaskAssignment, "scope">) =>
	createHash("sha256").update(reviewJson(scope)).digest("hex");

/** `subject` is the server's field, such as `economics`. Work with a blocker is `blocked` and cannot be submitted. */
export function draftedWork({
	subject,
	task,
	revision,
	evidence,
	...content
}: Content & {
	subject: string;
	task: TaskAssignment;
	revision: string;
	evidence: WorkProduct["evidence"];
}): WorkProduct {
	const identity = workIdentity(task);
	const work = validateContract({
		contractVersion: "0.1.0",
		kind: "work-product",
		scope: task.scope,
		taskRevision: task.revision,
		artifact: {
			id: `work.${subject}.${identity}`,
			revision,
			uri: `urn:shaleyeah:${subject}:${identity}:${encodeURIComponent(revision)}`,
		},
		status: content.blockers.length ? "blocked" : "ready_for_review",
		inputs: task.inputs,
		evidence,
		...content,
		review: { status: "unreviewed", decisionRefs: [] },
	});
	return work as WorkProduct;
}
