import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { draftCheck, draftedReview } from "../src/drafted-review.js";

const scope = { customerId: "operator", assetId: "well", taskId: "task-1", employeeId: "analyst" };
const task = {
	contractVersion: "0.1.0",
	kind: "task-assignment",
	id: "task-1",
	revision: "r1",
	scope,
	outcome: "Review one note",
	requiredCapabilities: ["review"],
	inputs: [{ id: "evidence.one", revision: "r1", uri: "urn:one" }],
	constraints: [],
	status: "assigned",
	workProductRefs: [],
	reviewDecisionRefs: [],
};
const requester = { subjectId: "run", customerId: "operator", employeeId: "analyst", scopes: ["note:review"] };
const role = draftedReview({
	id: "note",
	operation: "record_note",
	consequence: "private-record",
	destination: "private-notes",
	humanScope: "note:human-review",
	employeeScopes: ["note:review"],
	packetVersion: "note-review-0.1.0",
	payloadKey: "note",
	payload: z.object({ text: z.string() }).strict(),
	requestedDecision: "Keep this private note.",
});
const policy = {
	version: "0.1.0",
	id: "review.note",
	revision: "r1",
	task,
	requester,
	reviewerIds: ["owner"],
	operation: "record_note",
	destination: "private-notes",
	expiresAt: "2099-01-01T00:00:00Z",
	grantTtlSeconds: 600,
	maxPacketBytes: 100_000,
	maxRecords: 5,
	requiredGates: ["eval-present", "no-blockers", "evidence-present"],
	allowedUsagePolicies: [{ id: "policy.data", version: "r1" }],
	contextPolicy: { id: "policy.context", version: "r1" },
	retentionPolicy: { id: "policy.retention", version: "r1" },
	revoked: false,
};
const evaluations = [{ id: "eval.note", revision: "not-run", result: "pending", failures: [] }];

test("a submission holds the work, its context, the checks and the role's own part, and nothing else", () => {
	const submitted = { work: {}, context: {}, evaluations, note: { text: "One" } };
	assert.deepEqual(role.candidateSchema.parse(submitted), submitted);
	assert.deepEqual(role.adapter.payload(submitted as never), { text: "One" });
	for (const change of [{ approved: true }, { note: { text: "One", approved: true } }, { note: undefined }])
		assert.equal(role.candidateSchema.safeParse({ ...submitted, ...change }).success, false);
});

test("an operator cannot switch off one of the checks before an approval", () => {
	assert.equal(role.parsePolicy(policy).id, "review.note");
	for (const requiredGates of [[], ["no-blockers", "evidence-present"], ["no-blockers", "no-blockers", "eval-present"]])
		assert.throws(() => role.parsePolicy({ ...policy, requiredGates }), { code: "required_gates" });
});

test("the server derives the work again and refuses any other", async () => {
	const asked: unknown[] = [];
	const drafted = { work: { artifact: { revision: "r7" }, status: "ready_for_review" }, note: { text: "One" } };
	const compare = draftCheck(role, async (request) => {
		asked.push(request);
		return drafted;
	});
	const check = (candidate: object) => compare({ ...drafted, ...candidate } as never, policy as never, []);
	await check({});
	assert.deepEqual(asked, [
		{ taskRef: { id: "task-1", revision: "r1" }, payload: { text: "One" }, revision: "r7", who: requester },
	]);
	await assert.rejects(check({ note: { text: "Two" } }), { code: "source_fidelity_mismatch" });
	await assert.rejects(check({ work: { ...drafted.work, status: "blocked" } }), { code: "source_fidelity_mismatch" });
});
