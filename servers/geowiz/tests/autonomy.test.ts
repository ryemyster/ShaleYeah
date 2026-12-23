import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import type { AutonomySettings, AutonomyStop } from "@shaleyeah/contracts/autonomy";
import { EmployeeReviewWorkflow } from "@shaleyeah/sdk";
import { loadReviewBinding } from "../src/review-config.js";
import { geowizReviewAdapter, type ReviewError, type ReviewWorkflow } from "../src/review-workflow.js";
import { reviewFixture } from "./fixtures/review-fixture.js";

const passed = { status: "passed", policy: { id: "policy.scorecard", revision: "r1" } };

/** One employee whose owner lets a policy approve private findings. */
async function autonomous(change: (settings: AutonomySettings["policies"][0]) => void = () => {}) {
	const host = {
		owners: ["human-owner"],
		stop: { version: "0.1.0", kind: "autonomy-stop", stopAll: false, stoppedEmployees: [] } as AutonomyStop | undefined,
		scorecard: passed as unknown,
		asked: [] as unknown[],
		told: [] as unknown[],
		reachable: true,
	};
	const f = await reviewFixture({
		ownerIds: async () => host.owners,
		stop: async () => host.stop,
		scorecard: async (work) => {
			host.asked.push(work);
			return host.scorecard;
		},
		notify: async (approval) => {
			if (!host.reachable) throw new Error("mail server is down");
			host.told.push(approval);
		},
	});
	const { customerId, employeeId } = f.requester;
	const policy: AutonomySettings["policies"][0] = {
		id: "routine",
		revision: "r1",
		scope: { customerId, employeeId, assetId: null, capability: null },
		operation: "save_finding",
		mode: "auto_approve",
		conditions: {
			qualification: "fixture",
			maxEvidenceAgeSeconds: 315360000,
			maxPerDay: 2,
			limits: [{ field: "confidence", minimum: 0, maximum: 0.5 }],
			scorecard: null,
		},
		expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
	};
	change(policy);
	const settings: AutonomySettings = { version: "0.1.0", kind: "autonomy-settings", policies: [policy] };
	await f.workflow.setAutonomy(settings, f.reviewer);
	f.advance(1);
	let head: string | null = null;
	const submit = async (revision = "r1", workflow = f.workflow) => {
		const candidate = structuredClone(f.candidate);
		candidate.work.artifact = { ...candidate.work.artifact, revision };
		const receipt = await workflow.prepare(candidate, f.requester, head);
		head = receipt.packetDigest;
		return receipt as typeof receipt & {
			waitsForPerson?: string[];
			approver?: string;
			policyRef?: unknown;
			grantId?: string;
		};
	};
	const save = (receipt: { reviewId: string; packetDigest: string; grantId?: string }) =>
		f.workflow.execute(
			{ reviewId: receipt.reviewId, packetDigest: receipt.packetDigest, grantId: receipt.grantId ?? "none" },
			f.requester,
		);
	return { ...f, host, settings, policy, submit, save };
}
const refused = (code: string) => (error: ReviewError) => error.code === code;

test("covered work is approved in the policy's name, saved, and listed for a later look", async () => {
	const f = await autonomous();
	try {
		const receipt = await f.submit();
		assert.equal(receipt.state, "approved");
		assert.equal(receipt.approver, "policy");
		assert.deepEqual(receipt.policyRef, { id: "routine", revision: "r1" });
		assert.equal((await f.save(receipt)).stored, true);
		assert.equal(f.workflow.findingCount(), 1);
		const { decision } = await f.workflow.inspect(receipt.reviewId, f.reviewer);
		assert.equal(decision.reviewer.principalId, "autonomy:routine:r1");
		assert.match(decision.reason, /No person has reviewed it yet/);
		const event = f.workflow.auditRecords().find((entry) => entry.eventType === "review") as {
			refs: { kind: string; id: string }[];
		};
		assert.ok(event.refs.some(({ kind, id }) => kind === "profile" && id === "autonomy.routine"));
		assert.deepEqual(
			(await f.workflow.reviewLater(f.reviewer)).map(({ reviewId }) => reviewId),
			[receipt.reviewId],
		);
		const [outcome] = (await f.workflow.outcomes(f.reviewer)).reviews;
		assert.equal(outcome.decision?.approver, "policy", "A scorecard must not count this as a person's approval");
	} finally {
		f.close();
	}
});

for (const [name, change, reasons] of [
	["a value outside its limit", (p) => (p.conditions.limits[0].maximum = 0.05), ["outside_limits"]],
	["a limit on a missing value", (p) => (p.conditions.limits[0].field = "metadata.netFeet"), ["outside_limits"]],
	["an old source", (p) => (p.conditions.maxEvidenceAgeSeconds = 1), ["stale_evidence"]],
	["a stronger qualification", (p) => (p.conditions.qualification = "live"), ["qualification_level"]],
	["a rule for a person", (p) => (p.mode = "human_review"), ["human_review_policy"]],
	["another asset", (p) => (p.scope.assetId = "elsewhere"), ["no_policy"]],
	[
		"a scorecard that nobody has set up",
		(p) => (p.conditions.scorecard = { id: "policy.other", revision: "r1" }),
		["scorecard_unavailable"],
	],
] as [string, (policy: AutonomySettings["policies"][0]) => void, string[]][])
	test(`${name} leaves the work for a person and says why`, async () => {
		const f = await autonomous(change);
		try {
			const receipt = await f.submit();
			assert.equal(receipt.state, "awaiting-review");
			assert.deepEqual(receipt.waitsForPerson, reasons);
			await assert.rejects(f.save(receipt), refused("approval_required"));
			const done = await f.workflow.decide(receipt.reviewId, receipt.packetDigest, "approve", "Checked", f.reviewer);
			assert.equal(done.state, "approved");
			assert.equal((await f.save(done)).stored, true);
		} finally {
			f.close();
		}
	});

test("the scorecard is asked about the version that made this work, and only a pass counts", async () => {
	const f = await autonomous((p) => (p.conditions.scorecard = passed.policy));
	try {
		for (const [answer, reason] of [
			[{ ...passed, status: "insufficient_evidence" }, "scorecard_insufficient_evidence"],
			[{ ...passed, status: "regressed" }, "scorecard_regressed"],
			[{ status: "passed", policy: { id: "policy.easier", revision: "r1" } }, "scorecard_unavailable"],
			[{ passed: true }, "scorecard_unavailable"],
			[undefined, "scorecard_unavailable"],
		] as [unknown, string][]) {
			f.host.scorecard = answer;
			const receipt = await f.submit(`s${f.host.asked.length}`);
			assert.deepEqual(receipt.waitsForPerson, [reason]);
		}
		const { id, revision } = f.candidate.context;
		assert.deepEqual(f.host.asked[0], { contextRef: { id, revision } });
		// Evidence that arrives later releases waiting work at the next look, without a new submission.
		f.host.scorecard = passed;
		const waiting = (await f.workflow.outcomes(f.reviewer)).reviews.at(-1);
		assert.equal((await f.workflow.status(waiting?.reviewId, f.requester)).state, "approved");
	} finally {
		f.close();
	}
});

for (const [name, flip] of [
	["everything", (stop) => (stop.stopAll = true)],
	["this employee", (stop) => stop.stoppedEmployees.push("employee.geologist")],
] as [string, (stop: AutonomyStop) => void][])
	test(`stopping ${name} also takes back an approval that was not used yet`, async () => {
		const f = await autonomous();
		try {
			const receipt = await f.submit();
			assert.equal(receipt.state, "approved");
			flip(f.host.stop as AutonomyStop);
			await assert.rejects(f.save(receipt), refused("approval_required"));
			assert.equal(f.workflow.findingCount(), 0);
			const now = await f.workflow.status(receipt.reviewId, f.requester);
			assert.equal(now.state, "awaiting-review");
			assert.equal("grantId" in now, false);
			assert.equal((await f.workflow.outcomes(f.reviewer)).reviews[0].decision, null);
			assert.deepEqual((await f.submit("r2")).waitsForPerson, ["switched_off"]);
		} finally {
			f.close();
		}
	});

test("a switch that cannot be read means stop", async () => {
	const f = await autonomous();
	try {
		const receipt = await f.submit();
		f.host.stop = undefined;
		await assert.rejects(f.save(receipt), refused("approval_required"));
		assert.deepEqual((await f.submit("r2")).waitsForPerson, ["verification_unavailable"]);
	} finally {
		f.close();
	}
});

test("a changed policy covers new work only, and an old approval does not outlive it", async () => {
	const f = await autonomous();
	try {
		const receipt = await f.submit();
		await f.workflow.setAutonomy({ ...f.settings, policies: [{ ...f.policy, revision: "r2" }] }, f.reviewer);
		await assert.rejects(f.save(receipt), refused("approval_required"));
		const waiting = await f.workflow.status(receipt.reviewId, f.requester);
		assert.deepEqual((waiting as { waitsForPerson?: string[] }).waitsForPerson, ["submitted_before_policy"]);
		f.advance(1);
		assert.equal((await f.submit("r2")).state, "approved");
	} finally {
		f.close();
	}
});

test("nobody but the owner can change a policy, and every attempt is on record", async () => {
	const f = await autonomous();
	try {
		const wide = {
			...f.settings,
			policies: [{ ...f.policy, conditions: { ...f.policy.conditions, maxPerDay: 1000 } }],
		};
		for (const who of [
			f.requester,
			{ ...f.requester, scopes: [...f.requester.scopes, "geowiz:human-review"] },
			{ ...f.reviewer, subjectId: "chief-of-staff" },
			{ ...f.reviewer, customerId: "someone-else" },
		])
			await assert.rejects(f.workflow.setAutonomy(wide, who), refused("authority_denied"));
		f.host.owners = [];
		await assert.rejects(f.workflow.setAutonomy(wide, f.reviewer), refused("authority_denied"));
		f.host.owners = ["human-owner", f.requester.subjectId];
		await assert.rejects(f.workflow.setAutonomy(wide, f.requester), refused("authority_denied"));
		for (const bad of [
			{},
			{ ...f.settings, policies: [{ ...f.policy, operation: "publish" }] },
			{ ...f.settings, policies: [{ ...f.policy, scope: { ...f.policy.scope, employeeId: "employee.reporter" } }] },
			{ ...f.settings, approved: true },
		])
			await assert.rejects(f.workflow.setAutonomy(bad, f.reviewer), refused("invalid_policy"));
		const audit = f.workflow.auditRecords().filter(({ operation }) => operation === "set-autonomy");
		assert.deepEqual(
			audit.map(({ outcome }) => outcome),
			["changed", ...Array(6).fill("authority_denied"), ...Array(4).fill("invalid_policy")],
		);
		assert.equal(audit[0].previousDigest, null);
	} finally {
		f.close();
	}
});

test("an action with a binding effect cannot be given to a policy", async () => {
	const f = await autonomous();
	const binding = new (class extends EmployeeReviewWorkflow {})(f.directory, f.options, {
		...geowizReviewAdapter,
		consequence: "capital-commitment",
	});
	const undeclared = new (class extends EmployeeReviewWorkflow {})(f.directory, f.options, {
		...geowizReviewAdapter,
		consequence: undefined,
	});
	try {
		for (const workflow of [binding, undeclared]) {
			await assert.rejects(workflow.setAutonomy(f.settings, f.reviewer), refused("human_only_action"));
			// Even settings that are already stored change nothing for such an action.
			const receipt = await f.submit(workflow === binding ? "b1" : "u1", workflow as ReviewWorkflow);
			assert.deepEqual(receipt.waitsForPerson, ["human_only_action"]);
		}
	} finally {
		binding.close();
		undeclared.close();
		f.close();
	}
});

test("a person can undo a saved approval, or confirm it, whenever they look", async () => {
	const f = await autonomous();
	try {
		const first = await f.submit();
		await f.save(first);
		// The task has ended by the time that the owner looks.
		f.advance(7200);
		f.policy.expiresAt = "2026-01-01T00:00:00Z";
		const undone = await f.workflow.decide(first.reviewId, first.packetDigest, "reject", "Wrong well", f.reviewer);
		assert.equal(undone.state, "rejected");
		assert.equal(f.workflow.findingCount(), 0);
		await assert.rejects(f.save(first), () => true);
		assert.deepEqual(await f.workflow.reviewLater(f.reviewer), []);
		const [outcome] = (await f.workflow.outcomes(f.reviewer)).reviews;
		assert.deepEqual([outcome.decision?.status, outcome.decision?.approver], ["rejected", "person"]);
	} finally {
		f.close();
	}
	const g = await autonomous();
	try {
		const receipt = await g.submit();
		await g.save(receipt);
		const confirmed = await g.workflow.decide(receipt.reviewId, receipt.packetDigest, "approve", "Agreed", g.reviewer);
		assert.equal(confirmed.state, "completed");
		assert.equal("approver" in confirmed, false);
		assert.equal(g.workflow.findingCount(), 1);
		assert.equal((await g.save(receipt)).stored, true, "An exact retry still returns the recorded save");
		await assert.rejects(
			g.workflow.decide(receipt.reviewId, receipt.packetDigest, "reject", "Too late", g.reviewer),
			refused("revision_mismatch"),
		);
	} finally {
		g.close();
	}
});

test("a day's limit holds even after approvals are undone", async () => {
	const f = await autonomous();
	try {
		for (const revision of ["r1", "r2"]) {
			const receipt = await f.submit(revision);
			assert.equal(receipt.state, "approved");
			await f.workflow.decide(receipt.reviewId, receipt.packetDigest, "reject", "No", f.reviewer);
		}
		assert.deepEqual((await f.submit("r3")).waitsForPerson, ["daily_limit"]);
	} finally {
		f.close();
	}
});

test("an owner who asked to be told is told first, or a person decides", async () => {
	const f = await autonomous((p) => (p.mode = "auto_approve_and_notify"));
	try {
		const receipt = await f.submit();
		assert.equal(receipt.state, "approved");
		assert.deepEqual(f.host.told, [{ reviewId: receipt.reviewId, policy: { id: "routine", revision: "r1" } }]);
		f.host.reachable = false;
		assert.deepEqual((await f.submit("r2")).waitsForPerson, ["verification_unavailable"]);
	} finally {
		f.close();
	}
});

test("without autonomy settings nothing changes", async () => {
	const f = await reviewFixture();
	try {
		const receipt = await f.workflow.prepare(f.candidate, f.requester, null);
		assert.equal(receipt.state, "awaiting-review");
		assert.equal("waitsForPerson" in receipt, false);
		await assert.rejects(
			f.workflow.setAutonomy({ version: "0.1.0", kind: "autonomy-settings", policies: [] }, f.reviewer),
			refused("authority_denied"),
		);
	} finally {
		f.close();
	}
});

test("the owner works with private files and commands, and the scorecard answer comes from another process", async () => {
	const f = await reviewFixture();
	const file = (name: string, value: unknown, mode = 0o600) => {
		const target = path.join(f.directory, name);
		writeFileSync(target, typeof value === "string" ? value : JSON.stringify(value), { mode });
		return target;
	};
	const stop = (stopAll: boolean) =>
		file("stop.json", { version: "0.1.0", kind: "autonomy-stop", stopAll, stoppedEmployees: [] });
	// Stands in for the installed Python gate: it answers only if it was asked the way that one expects.
	const gate = file(
		"gate",
		`#!/bin/sh
case "$*" in
	"-I -m shaleyeah_employee.scorecards --store "*" --customer operator-demo gate-work --runs "*" --context="*" --context-revision="*) ;;
	*) exit 1 ;;
esac
echo '{"status":"passed","policy":{"id":"policy.scorecard","revision":"r1"},"reasons":[]}'
`,
		0o700,
	);
	const configFile = file("review.json", {
		directory: f.directory,
		sourceConfigFile: file("sources.json", f.config),
		sourceAuditFile: path.join(f.directory, "source-audit.jsonl"),
		policy: f.policy,
		localReviewer: { uid: process.getuid?.(), subjectId: f.reviewer.subjectId },
		sensitiveFiles: [file("secret", "fixture-secret-value")],
		autonomy: {
			ownerIds: [f.reviewer.subjectId],
			stopFile: stop(false),
			notifyFile: path.join(f.directory, "told.jsonl"),
			scorecardConfigFile: file("scorecards.json", {
				version: "0.1.0",
				pythonExecutable: gate,
				storeDirectory: f.directory,
				customerId: "operator-demo",
				runsFile: file("runs.jsonl", ""),
				policyFile: file("scorecard-policy.json", {}),
			}),
		},
	});
	const cli = async (...args: string[]) => {
		const script = new URL("../examples/review.mjs", import.meta.url).pathname;
		const { stdout } = await promisify(execFile)(process.execPath, [script, ...args], {
			env: { ...process.env, GEOWIZ_REVIEW_CONFIG_FILE: configFile },
		});
		return JSON.parse(stdout);
	};
	const { customerId, employeeId } = f.requester;
	const policies = [
		{
			id: "routine",
			revision: "r1",
			scope: { customerId, employeeId, assetId: null, capability: null },
			operation: "save_finding",
			mode: "auto_approve_and_notify",
			conditions: {
				qualification: "fixture",
				maxEvidenceAgeSeconds: 315360000,
				maxPerDay: 5,
				limits: [],
				scorecard: { id: "policy.scorecard", revision: "r1" },
			},
			expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
		},
	];
	const { workflow } = await loadReviewBinding(configFile);
	try {
		assert.deepEqual(
			await cli("autonomy", file("policy.json", { version: "0.1.0", kind: "autonomy-settings", policies })),
			{
				policies: [{ id: "routine", revision: "r1", mode: "auto_approve_and_notify" }],
			},
		);
		// This deployment has no qualification evidence, so even a covered finding waits.
		const first = await workflow.prepare(f.candidate, f.requester, null);
		assert.deepEqual((first as { waitsForPerson?: string[] }).waitsForPerson, ["qualification_required"]);
		Object.assign((workflow as unknown as { options: object }).options, {
			qualificationGuard: f.options.qualificationGuard,
		});
		const now = await workflow.status(first.reviewId, f.requester);
		assert.equal(now.state, "approved");
		assert.match(readFileSync(path.join(f.directory, "told.jsonl"), "utf8"), /"policy":\{"id":"routine"/);
		assert.deepEqual(
			(await cli("later")).map(({ reviewId }: { reviewId: string }) => reviewId),
			[first.reviewId],
		);
		stop(true);
		await assert.rejects(
			workflow.execute(
				{ reviewId: now.reviewId, packetDigest: now.packetDigest, grantId: (now as { grantId: string }).grantId },
				f.requester,
			),
			refused("approval_required"),
		);
		assert.deepEqual(await cli("later"), []);
	} finally {
		workflow.close();
		f.close();
	}
});
