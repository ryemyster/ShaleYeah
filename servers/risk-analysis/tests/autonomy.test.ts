import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import type { AutonomySettings, AutonomyStop } from "@shaleyeah/contracts/autonomy";
import { EmployeeReviewWorkflow } from "@shaleyeah/sdk";
import { loadRiskBinding } from "../src/configuration.js";
import { RiskReviewWorkflow, riskReviewAdapter } from "../src/review-workflow.js";
import { localBindingFixture } from "./fixtures/local-binding.js";
import { qualifyPacket, reviewCandidate } from "./fixtures/qualification.js";
import { reviewFixture } from "./fixtures/review.js";
import { now, ref, who } from "./fixtures/risk.js";

type Policy = AutonomySettings["policies"][0];
type Receipt = { reviewId: string; packetDigest: string; state: string; grantId?: string; waitsForPerson?: string[] };

const LOSS = "summary.expectedLoss";
const routine = (expiresAt: string): Policy => ({
	id: "routine",
	revision: "r1",
	scope: { customerId: who.customerId, employeeId: who.employeeId, assetId: null, capability: null },
	operation: "record_risk_assessment",
	mode: "auto_approve",
	conditions: {
		qualification: "fixture",
		maxEvidenceAgeSeconds: 86400,
		maxPerDay: 2,
		limits: [{ field: LOSS, minimum: null, maximum: 100 }],
		scorecard: null,
	},
	expiresAt,
});
const settings = (...policies: Policy[]): AutonomySettings => ({
	version: "0.1.0",
	kind: "autonomy-settings",
	policies,
});
const going: AutonomyStop = { version: "0.1.0", kind: "autonomy-stop", stopAll: false, stoppedEmployees: [] };
const grant = ({ reviewId, packetDigest, grantId = "none" }: Receipt) => ({ reviewId, packetDigest, grantId });

/** A review whose owner lets a policy approve private appraisals. */
async function autonomous(change: (policy: Policy) => void = () => {}) {
	const f = await reviewFixture();
	const host = { stop: structuredClone(going) };
	let clock = now;
	const options = {
		...f.options,
		clock: () => clock,
		autonomy: { ownerIds: async () => [f.reviewer.subjectId], stop: async () => host.stop },
	};
	f.workflow.close();
	const workflow = new RiskReviewWorkflow(f.directory, options);
	const policy = routine("2026-01-03T00:00:00Z");
	change(policy);
	await workflow.setAutonomy(settings(policy), f.reviewer);
	clock = new Date(now.getTime() + 1000);
	const submit = async (): Promise<Receipt> => workflow.prepare(await f.candidate(), who, null);
	const close = () => {
		workflow.close();
		f.close();
	};
	return { ...f, host, options, policy, workflow, submit, close };
}

test("a covered appraisal is approved in the policy's name, saved, listed for later and can be undone", async () => {
	const f = await autonomous();
	try {
		const receipt = await f.submit();
		assert.deepEqual([receipt.state, (receipt as { approver?: string }).approver], ["approved", "policy"]);
		assert.equal((await f.workflow.execute(grant(receipt), who)).stored, true);
		const later = await f.workflow.reviewLater(f.reviewer);
		assert.deepEqual(
			later.map(({ reviewId }) => reviewId),
			[receipt.reviewId],
		);
		await f.workflow.decide(receipt.reviewId, receipt.packetDigest, "reject", "Wrong weights", f.reviewer);
		assert.equal(f.workflow.findingCount(), 0);
	} finally {
		f.close();
	}
});

for (const [name, change, reasons] of [
	["a loss above the limit", (p) => (p.conditions.limits[0].maximum = 79), ["outside_limits"]],
	[
		"a limit on a number that the appraisal does not have",
		(p) => (p.conditions.limits[0].field = "summary.netPresentValue"),
		["outside_limits"],
	],
	["an old source", (p) => (p.conditions.maxEvidenceAgeSeconds = 1), ["stale_evidence"]],
	["a stronger qualification", (p) => (p.conditions.qualification = "live"), ["qualification_level"]],
	["a rule for a person", (p) => (p.mode = "human_review"), ["human_review_policy"]],
	["another asset", (p) => (p.scope.assetId = "elsewhere"), ["no_policy"]],
] as [string, (policy: Policy) => void, string[]][])
	test(`${name} leaves the appraisal for a person and says why`, async () => {
		const f = await autonomous(change);
		try {
			const receipt = await f.submit();
			assert.deepEqual([receipt.state, receipt.waitsForPerson], ["awaiting-review", reasons]);
			await assert.rejects(f.workflow.execute(grant(receipt), who), /approval_required/);
			const done = await f.workflow.decide(receipt.reviewId, receipt.packetDigest, "approve", "Checked", f.reviewer);
			assert.equal((await f.workflow.execute(grant(done), who)).stored, true);
		} finally {
			f.close();
		}
	});

test("an appraisal without the limited number goes to a person: a correlation that is not there is not a pass", async () => {
	const f = await autonomous(
		(p) => (p.conditions.limits = [{ field: "correlations.correlation.value", minimum: -1, maximum: 1 }]),
	);
	try {
		// A risk that occurs in every state has no variance, so nothing can be compared.
		const { register, scenarios } = f;
		const always = register.entries[0].riskRef;
		for (const state of scenarios.models[0].states)
			state.riskRefs = [always, ...state.riskRefs.filter(({ id }: { id: string }) => id !== always.id)];
		f.texts.set("scenarios", JSON.stringify(scenarios));
		f.bind();
		const receipt = await f.submit();
		assert.deepEqual([receipt.state, receipt.waitsForPerson], ["awaiting-review", ["outside_limits"]]);
	} finally {
		f.close();
	}
});

test("the stop switch takes back an approval that was not used yet", async () => {
	const f = await autonomous();
	try {
		const receipt = await f.submit();
		f.host.stop.stoppedEmployees.push(who.employeeId);
		await assert.rejects(f.workflow.execute(grant(receipt), who), /approval_required/);
		assert.equal(f.workflow.findingCount(), 0);
		assert.deepEqual((await f.workflow.status(receipt.reviewId, who)).state, "awaiting-review");
	} finally {
		f.close();
	}
});

test("the employee cannot widen its own policy, whatever it claims to be", async () => {
	const f = await autonomous();
	try {
		const wider = structuredClone(f.policy);
		wider.conditions.maxPerDay = 1000;
		for (const caller of [who, { ...who, scopes: [...who.scopes, "risk:human-review"] }])
			await assert.rejects(f.workflow.setAutonomy(settings(wider), caller), /authority_denied/);
		const candidate = { ...(await f.candidate()), autonomy: settings(wider) };
		await assert.rejects(f.workflow.prepare(candidate, who, null));
	} finally {
		f.close();
	}
});

test("accepting a risk, relaxing the policy and certifying compliance can never be given to a policy", async () => {
	const f = await autonomous();
	const committing = new (class extends EmployeeReviewWorkflow {})(
		f.directory,
		{ ...f.options, sources: { request: (id: string) => id, fetch: async () => assert.fail("nothing is read") } },
		{ ...riskReviewAdapter, consequence: "capital-commitment" },
	);
	try {
		for (const operation of ["accept_residual_risk", "relax_risk_policy", "certify_compliance", "commit_capital"])
			await assert.rejects(f.workflow.setAutonomy(settings({ ...f.policy, operation }), f.reviewer), /invalid_policy/);
		await assert.rejects(committing.setAutonomy(settings(f.policy), f.reviewer), /human_only_action/);
	} finally {
		committing.close();
		f.close();
	}
});

test("the owner sets, stops and looks back with private files, and the installed evaluation decides", async () => {
	const f = await localBindingFixture({ liveClock: true });
	const write = async (name: string, value: unknown) => {
		const file = path.join(f.root, name);
		await fs.writeFile(file, JSON.stringify(value), { mode: 0o600 });
		return file;
	};
	const human = async (...args: string[]) => {
		const env = { PATH: process.env.PATH ?? "", RISK_ANALYSIS_CONFIG_FILE: f.file };
		const command = [path.resolve("examples/review.mjs"), ...args];
		return JSON.parse((await promisify(execFile)(process.execPath, command, { env, timeout: 30000 })).stdout);
	};
	const { policy } = f.config.review;
	const settingsFile = path.join(f.root, "qualification.json");
	const notifyFile = path.join(f.root, "approvals.jsonl");
	Object.assign(f.config.review, { qualificationConfigFile: settingsFile });
	await f.write();
	const before = await loadRiskBinding(f.file);
	const told = { ...routine(policy.expiresAt), mode: "auto_approve_and_notify" as const };
	const policyFile = await write("policy.json", settings(told));
	await assert.rejects(human("autonomy", policyFile), /authority_denied/, "off until the owner configures it");
	before.close();

	const stopFile = await write("stop.json", going);
	const autonomy = { ownerIds: ["human-owner"], stopFile, notifyFile };
	Object.assign(f.config.review, { autonomy });
	await f.write();
	const { service, reviewWorkflow, localPrincipal, close } = await loadRiskBinding(f.file);
	assert.ok(reviewWorkflow);
	try {
		await human("autonomy", policyFile);
		const draft = await service.draft(ref, "joint.fixture", "r1", localPrincipal);
		const first: Receipt = await reviewWorkflow.prepare(reviewCandidate(draft, policy), localPrincipal, null);
		assert.equal(first.state, "awaiting-review", "nothing qualifies this packet yet");
		const packetFile = path.join(f.root, "packet.json");
		await human("inspect", first.reviewId, packetFile);
		await qualifyPacket(f.root, { packetFile, draft, settingsFile });
		const approved: Receipt = await reviewWorkflow.status(first.reviewId, localPrincipal);
		assert.equal(approved.state, "approved", JSON.stringify(approved));
		assert.match(await fs.readFile(notifyFile, "utf8"), /"policy":\{"id":"routine","revision":"r1"\}/);
		assert.equal((await reviewWorkflow.execute(grant(approved), localPrincipal)).stored, true);
		assert.deepEqual(
			(await human("later")).map(({ reviewId }: Receipt) => reviewId),
			[first.reviewId],
		);
		autonomy.stopFile = await write("other-stop.json", going);
		await f.write();
		await assert.rejects(reviewWorkflow.status(first.reviewId, localPrincipal), "another switch needs a restart");
	} finally {
		close();
		await f.close();
	}
});
