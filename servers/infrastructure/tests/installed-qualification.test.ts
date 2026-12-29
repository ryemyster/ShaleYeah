import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { loadInfrastructureBinding } from "../src/configuration.js";
import { improvementStep, scorecardPolicy } from "./fixtures/improvement.js";
import { ref } from "./fixtures/infrastructure.js";
import { localBindingFixture } from "./fixtures/local-binding.js";
import { python, qualifyPacket, reviewCandidate } from "./fixtures/qualification.js";

test("separate human CLI and installed Infrastructure verifier gate exact private Infrastructure packet storage", async () => {
	const f = await localBindingFixture({ liveClock: true });
	const settingsFile = path.join(f.root, "qualification.json");
	Object.assign(f.config.review, { qualificationConfigFile: settingsFile });
	await f.write();
	let binding = await loadInfrastructureBinding(f.file);
	const human = (args: string[]) =>
		promisify(execFile)(process.execPath, [path.resolve("examples/review.mjs"), ...args], {
			env: { PATH: process.env.PATH ?? "", INFRASTRUCTURE_CONFIG_FILE: f.file },
			timeout: 30000,
		});
	try {
		const draft = await binding.service.draft(ref, f.proposal, "r1", binding.localPrincipal);
		const candidate = reviewCandidate(draft, f.config.review.policy);
		const prepared = await binding.reviewWorkflow!.prepare(candidate, binding.localPrincipal, null);
		await assert.rejects(
			binding.reviewWorkflow!.decide(
				prepared.reviewId,
				prepared.packetDigest,
				"approve",
				"An evaluation label alone is insufficient",
				await binding.reviewer!(),
			),
			/verification_unavailable/,
		);
		assert.equal(
			(await binding.reviewWorkflow!.status(prepared.reviewId, binding.localPrincipal)).state,
			"awaiting-review",
		);
		const packetFile = path.join(f.root, "packet.json");
		await human(["inspect", prepared.reviewId, packetFile]);
		const { decision, evidenceDirectory } = await qualifyPacket(f.root, { packetFile, draft, settingsFile });
		assert.equal(decision.status, "passed");
		assert.equal(decision.professionalAcceptance, false);
		const reasonFile = path.join(f.root, "reason.json");
		await fs.writeFile(
			reasonFile,
			JSON.stringify({
				reason: "Reviewed exact synthetic cited packet and declared scope; no infrastructure clearance",
			}),
			{ mode: 0o600 },
		);
		const approved = await human(["decide", prepared.reviewId, prepared.packetDigest, "approve", reasonFile]);
		assert.equal(JSON.parse(approved.stdout).state, "approved");
		const status = await binding.reviewWorkflow!.status(prepared.reviewId, binding.localPrincipal);
		const execution = { reviewId: status.reviewId, packetDigest: status.packetDigest, grantId: status.grantId };
		const stored = await binding.reviewWorkflow!.execute(execution, binding.localPrincipal);
		assert.equal(stored.stored, true);
		assert.equal(binding.reviewWorkflow!.findingCount(), 1);
		binding.close();
		binding = await loadInfrastructureBinding(f.file);
		assert.deepEqual(await binding.reviewWorkflow!.execute(execution, binding.localPrincipal), stored);
		assert.equal(binding.reviewWorkflow!.findingCount(), 1);
		const approvedPacket = path.join(f.root, "approved.json"),
			outcomes = path.join(f.root, "outcomes.json");
		await human(["inspect", prepared.reviewId, approvedPacket]);
		await human(["outcomes", outcomes]);
		assert.deepEqual(
			await improvementStep(python, f.root, {
				scope: f.current.task.scope,
				reviewer: "human-infrastructure-reviewer",
				approved: approvedPacket,
				outcomes,
				scorecardPolicy: await scorecardPolicy(f.root),
			}),
			{ remembered: draft.work.artifact.id },
		);
		const policyFile = path.join(evidenceDirectory, "policy.json");
		const policy = JSON.parse(await fs.readFile(policyFile, "utf8"));
		policy.revision = "unreviewed-change";
		await fs.writeFile(policyFile, JSON.stringify(policy));
		await assert.rejects(binding.reviewWorkflow!.execute(execution, binding.localPrincipal), /qualification/);
	} finally {
		binding.close();
		await f.close();
	}
});
