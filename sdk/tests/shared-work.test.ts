import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import type { TaskAssignment } from "@shaleyeah/contracts";
import { z } from "zod";
import { DraftedReviewWorkflow, draftedReview } from "../src/drafted-review.js";
import { draftedWork } from "../src/drafted-work.js";
import { type QualificationInput, reviewJson } from "../src/employee-review.js";
import { parseSharedWork } from "../src/shared-work.js";

const NOW = "2026-12-28T12:00:00.000Z";
const LATER = "2026-12-28T13:00:00.000Z";
const TEXT = "the private words of the source";
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const input = { id: "evidence.one", revision: hash(TEXT), uri: `urn:sha256:${hash(TEXT)}` };
const scope = { customerId: "operator", assetId: "well", taskId: "task-1", employeeId: "analyst" };
const task: TaskAssignment = {
	contractVersion: "0.1.0",
	kind: "task-assignment",
	id: "task-1",
	revision: "r1",
	scope,
	outcome: "Review one note",
	requiredCapabilities: ["review"],
	inputs: [input],
	constraints: [],
	status: "assigned",
	workProductRefs: [],
	reviewDecisionRefs: [],
};
const person = { customerId: "operator", employeeId: "analyst" };
const requester = { ...person, subjectId: "run", scopes: ["note:review"] };
const reviewer = { ...person, subjectId: "owner", scopes: ["note:human-review"] };
const usagePolicy = { id: "policy.data", version: "r1" };
const evidence = {
	id: "evidence.one",
	uri: "urn:one",
	hash: { algorithm: "sha256" as const, value: hash(TEXT) },
	revision: hash(TEXT),
	asOf: NOW,
	accessClassification: "restricted" as const,
	usagePolicy,
};
const review = draftedReview({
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
const work = draftedWork({
	subject: "note",
	task,
	revision: "r1",
	evidence: [evidence],
	findings: [
		{ id: "finding.depth", basis: "measured", value: 0, unit: "ft", evidenceIds: ["evidence.one"], assumptionIds: [] },
	],
	assumptions: [],
	uncertainty: "One note",
	blockers: [],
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
	expiresAt: LATER,
	grantTtlSeconds: 600,
	maxPacketBytes: 100_000,
	maxRecords: 5,
	requiredGates: ["eval-present", "no-blockers", "evidence-present"],
	allowedUsagePolicies: [usagePolicy],
	contextPolicy: { id: "policy.context", version: "r1" },
	retentionPolicy: { id: "policy.retention", version: "r1" },
	revoked: false,
};
const candidate = {
	work,
	note: { text: "the role's own part" },
	context: {
		contractVersion: "0.1.0",
		kind: "context-manifest",
		id: "context.analyst",
		revision: "r1",
		scope,
		taskRevision: "r1",
		contextPolicy: policy.contextPolicy,
		selectedEvidence: [evidence],
		workingArtifactRefs: [work.artifact],
		sharedKnowledge: [],
		assembledAt: NOW,
		retention: { policy: policy.retentionPolicy, expiresAt: LATER },
		budget: { maxItems: 4, maxBytes: 1000, maxTokens: 100 },
		blockers: [],
	},
	evaluations: [{ id: "eval.note", revision: "r1", result: "passed", failures: [] }],
};
const qualificationGuard = async (given: QualificationInput) => ({
	schemaVersion: "0.1.0",
	kind: "qualification-decision",
	status: "passed",
	promotionAllowed: true,
	qualification: given.qualification,
	codeRevision: "a".repeat(40),
	profileHash: "b".repeat(64),
	policyHash: "c".repeat(64),
	expiresAt: LATER,
	promotionBinding: {
		packetDigest: given.packetDigest,
		workHash: hash(reviewJson(given.workProduct)),
		scope,
		taskRevision: "r1",
		productRef: { id: work.artifact.id, revision: "r1" },
		reportHash: "d".repeat(64),
	},
});

/** A review of one note, up to the state that a test needs. */
async function reviewed(t: TestContext, until: "waiting" | "approved" | "saved") {
	const root = mkdtempSync(path.join(tmpdir(), "shared-work-"));
	const rights = { revoked: false };
	const workflow = new DraftedReviewWorkflow(
		root,
		{
			service: {
				reviewSource: async () => {
					if (rights.revoked) throw new Error("revoked");
					return { artifact: { artifact: input, evidence }, bytes: Buffer.from(TEXT) };
				},
			},
			currentPolicy: async () => policy,
			contentGuard: async () => true,
			qualificationGuard,
			clock: () => new Date(NOW),
		},
		review,
		async () => ({ work, note: candidate.note }),
	);
	t.after(() => {
		workflow.close();
		rmSync(root, { recursive: true, force: true });
	});
	const { reviewId, packetDigest } = await workflow.prepare(candidate, requester, null);
	if (until !== "waiting") {
		const { grantId } = await workflow.decide(reviewId, packetDigest, "approve", "Right", reviewer);
		if (until === "saved") await workflow.execute({ reviewId, packetDigest, grantId }, requester);
	}
	return { workflow, reviewId, rights };
}
const refuse = (code: string) => Object.assign(new Error(code), { code });

test("a reviewer gives saved work to one employee: the work and the decision, and no source", async (t) => {
	const { workflow, reviewId } = await reviewed(t, "saved");
	const shared = parseSharedWork(await workflow.share(reviewId, "reporter", reviewer), refuse);
	assert.deepEqual(shared.recipient, { customerId: "operator", employeeId: "reporter" });
	assert.deepEqual([shared.approvedBy, shared.sharedAt], ["person", NOW]);
	assert.deepEqual([shared.work.status, shared.work.review.status], ["final", "approved"]);
	assert.deepEqual(shared.work.findings, work.findings);
	assert.equal(shared.decision.reviewer.principalId, "owner");
	const text = JSON.stringify(shared);
	assert.ok(!text.includes(TEXT) && !text.includes(candidate.note.text), "neither the source nor the role's own part");
	const last = workflow.auditRecords().at(-1);
	assert.match(JSON.stringify(last), /share/);
});

test("work that is not saved, a wrong person and a source that was withdrawn share nothing", async (t) => {
	for (const until of ["waiting", "approved"] as const) {
		const { workflow, reviewId } = await reviewed(t, until);
		await assert.rejects(workflow.share(reviewId, "reporter", reviewer), /approval_required/);
	}
	const { workflow, reviewId, rights } = await reviewed(t, "saved");
	await assert.rejects(workflow.share(reviewId, "reporter", requester), /authority_denied/);
	await assert.rejects(workflow.share(reviewId, "a name with spaces", reviewer));
	rights.revoked = true;
	await assert.rejects(workflow.share(reviewId, "reporter", reviewer));
});

test("shared work that was changed afterwards is refused", async (t) => {
	const { workflow, reviewId } = await reviewed(t, "saved");
	const shared = await workflow.share(reviewId, "reporter", reviewer);
	const changes: [string, string, unknown, string][] = [
		["another decision", "decision.decision", "reject", "approval_required"],
		["another revision", "work.artifact.revision", "r2", "approval_required"],
		["a value that somebody edited", "work.findings.0.value", 14, "approval_required"],
		["another task", "task.scope.assetId", "elsewhere", "approval_required"],
		["a decision about another request", "decision.requestRef.id", "other", "approval_required"],
		["work that is not final", "work", work, "approval_required"],
		["no decision", "decision", undefined, "invalid_shared_work"],
		["a claim beside it", "published", true, "invalid_shared_work"],
		["a record in the wrong place", "task", work, "invalid_shared_work"],
	];
	for (const [name, place, value, code] of changes) {
		const altered = structuredClone(shared);
		const names = place.split(".");
		const last = names.pop() as string;
		const holder = names.reduce<object>((part, key) => Reflect.get(part, key), altered);
		Reflect.set(holder, last, value);
		assert.throws(() => parseSharedWork(altered, refuse), { code }, name);
	}
});
