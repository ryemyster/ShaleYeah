import assert from "node:assert/strict";
import { test } from "node:test";
import type { AutonomyPolicy, AutonomySettings, AutonomyStop } from "@shaleyeah/contracts/autonomy";
import { type AutonomyFacts, approvingPolicy, decideAutonomy, policyApprover } from "../src/autonomy.js";

const policy: AutonomyPolicy = {
	id: "monthly-refresh",
	revision: "r1",
	scope: { customerId: "operator", employeeId: "geologist", assetId: null, capability: null },
	operation: "save_finding",
	mode: "auto_approve",
	conditions: {
		qualification: "live",
		maxEvidenceAgeSeconds: 3600,
		maxPerDay: 3,
		limits: [{ field: "metadata.netFeet", minimum: 0, maximum: 100 }],
		scorecard: null,
	},
	expiresAt: "2027-01-01T00:00:00Z",
};
const facts: AutonomyFacts = {
	scope: { customerId: "operator", employeeId: "geologist", assetId: "north" },
	capabilities: ["geology.interpret"],
	operation: "save_finding",
	consequence: "private-record",
	qualification: "live",
	submittedAt: "2026-12-22T10:00:01Z",
	settingsSince: "2026-12-22T10:00:00Z",
	now: "2026-12-22T10:30:00Z",
	openBlockers: 0,
	evidenceAsOf: ["2026-12-22T10:00:00Z"],
	action: { metadata: { netFeet: 40 } },
	approvedToday: 0,
};
const running: AutonomyStop = { version: "0.1.0", kind: "autonomy-stop", stopAll: false, stoppedEmployees: [] };
const settings = (...policies: AutonomyPolicy[]): AutonomySettings => ({
	version: "0.1.0",
	kind: "autonomy-settings",
	policies,
});
const decide = (change: Partial<AutonomyFacts> = {}, policies = [policy], stop = running) =>
	decideAutonomy(settings(...policies), stop, { ...facts, ...change });

test("a policy stands in for a person only when every condition holds", () => {
	assert.deepEqual(decide(), { policy, reasons: [] });
});

for (const consequence of [
	"capital-commitment",
	"binding-bid",
	"legal-filing",
	"external-publication",
	"record-deletion",
	undefined,
] as const)
	test(`${consequence ?? "an undeclared action"} always needs a person, whatever the policy says`, () => {
		assert.deepEqual(decide({ consequence }).reasons, ["human_only_action"]);
	});

test("either switch sends everything to a person at once", () => {
	assert.deepEqual(decide({}, [policy], { ...running, stopAll: true }).reasons, ["switched_off"]);
	assert.deepEqual(decide({}, [policy], { ...running, stoppedEmployees: ["geologist"] }).reasons, ["switched_off"]);
	assert.equal(decide({}, [policy], { ...running, stoppedEmployees: ["reporter"] }).policy, policy);
});

for (const [name, change, reason] of [
	["open blockers", { openBlockers: 1 }, "open_blockers"],
	["an old source", { evidenceAsOf: ["2026-12-22T09:00:00Z", "2026-12-22T10:00:00Z"] }, "stale_evidence"],
	["a source from the future", { evidenceAsOf: ["2026-12-22T11:00:00Z"] }, "stale_evidence"],
	["no source", { evidenceAsOf: [] }, "stale_evidence"],
	["a source without a real date", { evidenceAsOf: ["recently"] }, "stale_evidence"],
	["a value above its limit", { action: { metadata: { netFeet: 101 } } }, "outside_limits"],
	["a missing value", { action: { metadata: {} } }, "outside_limits"],
	["a value given as text", { action: { metadata: { netFeet: "40" } } }, "outside_limits"],
	["an inherited value", { action: { metadata: Object.create({ netFeet: 40 }) } }, "outside_limits"],
	["a full day", { approvedToday: 3 }, "daily_limit"],
	["weaker qualification", { qualification: "fixture" }, "qualification_level"],
	["work that already waited", { submittedAt: "2026-12-22T10:00:00Z" }, "submitted_before_policy"],
	["an ended policy", { now: "2027-01-01T00:00:00Z" }, "policy_expired"],
	["another operation", { operation: "publish" }, "no_policy"],
	["another customer", { scope: { ...facts.scope, customerId: "other" } }, "no_policy"],
	["another employee", { scope: { ...facts.scope, employeeId: "reporter" } }, "no_policy"],
] as [string, Partial<AutonomyFacts>, string][])
	test(`${name} goes to a person`, () => {
		assert.deepEqual(decide(change), { policy: undefined, reasons: [reason] });
	});

test("every unmet condition is named", () => {
	assert.deepEqual(decide({ openBlockers: 1, approvedToday: 9 }).reasons, ["open_blockers", "daily_limit"]);
});

test("a rule for a person wins, and two rules for a policy are not a choice", () => {
	const exception = { ...policy, id: "north-by-hand", mode: "human_review" as const };
	const title = { ...exception, scope: { ...policy.scope, assetId: "north" } };
	assert.deepEqual(decide({}, [policy, title]).reasons, ["human_review_policy"]);
	assert.equal(decide({ scope: { ...facts.scope, assetId: "south" } }, [policy, title]).policy, policy);
	assert.deepEqual(decide({}, [policy, { ...policy, id: "second" }]).reasons, ["ambiguous_policies"]);
	const narrow = { ...policy, scope: { ...policy.scope, capability: "reserves.certify" } };
	assert.deepEqual(decide({}, [narrow]).reasons, ["no_policy"]);
	assert.deepEqual(decide({}, []).reasons, ["no_policy"]);
});

test("a policy's name can never pass for a person's", () => {
	assert.equal(policyApprover(policy), "autonomy:monthly-refresh:r1");
	assert.deepEqual(approvingPolicy("autonomy:monthly-refresh:r1"), { id: "monthly-refresh", revision: "r1" });
	for (const name of ["human-owner", "autonomy", "autonomy:only-one", "autonomy:a:b:c"])
		assert.equal(approvingPolicy(name), undefined);
});

test("a limit on a list holds for every entry, so one good forecast cannot let another through", () => {
	const limited = structuredClone(policy);
	limited.conditions.limits = [{ field: "forecasts.checks.error", minimum: null, maximum: 0.1 }];
	const reasons = (forecasts: unknown) => decide({ action: { forecasts } }, [limited]).reasons;
	const checked = (...errors: unknown[]) => ({ checks: errors.map((error) => ({ error })) });
	assert.deepEqual(reasons([checked(0.05, 0.1), checked(0)]), []);
	for (const bad of [
		[checked(0.05), checked(0.2)],
		[checked(0.05, 0.2)],
		[checked(0.05), {}],
		[checked(0.05), checked(null)],
		[checked(0.05), checked()],
		[],
	])
		assert.deepEqual(reasons(bad), ["outside_limits"], JSON.stringify(bad));
});
