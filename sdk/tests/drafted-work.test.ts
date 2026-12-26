import assert from "node:assert/strict";
import { test } from "node:test";
import type { TaskAssignment } from "@shaleyeah/contracts";
import { draftedWork } from "../src/drafted-work.js";

const scope = { customerId: "operator", assetId: "well", taskId: "task-1", employeeId: "analyst" };
const evidence = {
	id: "evidence.one",
	revision: "r1",
	uri: "urn:one",
	hash: { algorithm: "sha256" as const, value: "a".repeat(64) },
	asOf: "2026-01-02T00:00:00Z",
	accessClassification: "restricted" as const,
	usagePolicy: { id: "policy.data", version: "r1" },
};
const task = {
	contractVersion: "0.1.0",
	kind: "task-assignment",
	id: "task-1",
	revision: "r3",
	scope,
	outcome: "Write one note",
	requiredCapabilities: ["write"],
	inputs: [{ id: "evidence.one", revision: "r1", uri: "urn:one" }],
	constraints: [],
	status: "assigned",
	workProductRefs: [],
	reviewDecisionRefs: [],
} as TaskAssignment;
const finding = {
	id: "finding.depth",
	basis: "measured",
	value: 8400,
	unit: "FT",
	evidenceIds: ["evidence.one"],
	assumptionIds: [],
};
const content = { findings: [finding], assumptions: [], uncertainty: "Nobody has checked it", blockers: [] };
const draft = (change: object = {}) =>
	draftedWork({ subject: "note", task, revision: "r7", evidence: [evidence], ...content, ...change });

test("drafted work names its task, sources and revision, and is never reviewed", () => {
	const work = draft();
	assert.deepEqual([work.scope, work.taskRevision, work.inputs, work.evidence], [scope, "r3", task.inputs, [evidence]]);
	assert.match(work.artifact.id, /^work\.note\.[a-f0-9]{64}$/);
	assert.equal(work.artifact.uri, `urn:shaleyeah:note:${work.artifact.id.split(".")[2]}:r7`);
	assert.deepEqual([work.status, work.review], ["ready_for_review", { status: "unreviewed", decisionRefs: [] }]);
	assert.equal(draft({ revision: "r8" }).artifact.id, work.artifact.id, "a new revision is the same piece of work");
	const other = { ...task, scope: { ...scope, assetId: "another" } };
	assert.notEqual(draft({ task: other }).artifact.id, work.artifact.id);
});

test("work with a blocker cannot be ready, and incomplete work is refused", () => {
	const blocker = { code: "missing_input", message: "No price", references: [] };
	assert.equal(draft({ blockers: [blocker] }).status, "blocked");
	assert.throws(() => draft({ uncertainty: undefined }));
});
