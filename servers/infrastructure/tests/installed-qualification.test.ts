import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { loadInfrastructureBinding } from "../src/configuration.js";
import { ref } from "./fixtures/infrastructure.js";
import { localBindingFixture } from "./fixtures/local-binding.js";

test("separate human CLI and installed Infrastructure verifier gate exact private Infrastructure packet storage", async () => {
	const f = await localBindingFixture({ liveClock: true });
	const python =
		process.env.INFRASTRUCTURE_TEST_PYTHON ?? path.resolve("../../agents/infrastructure-planner/.venv/bin/python");
	const settingsFile = path.join(f.root, "qualification.json"),
		evidenceDirectory = path.join(f.root, "evidence");
	const codeRevision = process.env.INFRASTRUCTURE_TEST_CODE_REVISION ?? "a".repeat(40);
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
		const candidate = {
			work: draft.work,
			infrastructure: draft.infrastructure,
			context: {
				contractVersion: "0.1.0",
				kind: "context-manifest",
				id: "context.infrastructure",
				revision: "r1",
				scope: draft.work.scope,
				taskRevision: draft.work.taskRevision,
				contextPolicy: f.config.review.policy.contextPolicy,
				selectedEvidence: draft.work.evidence,
				workingArtifactRefs: [draft.work.artifact],
				sharedKnowledge: [],
				assembledAt: new Date().toISOString(),
				retention: { policy: f.config.review.policy.retentionPolicy, expiresAt: f.config.review.policy.expiresAt },
				budget: { maxItems: 16, maxBytes: 100000, maxTokens: 16000 },
				blockers: [],
			},
			evaluations: [{ id: "eval.infrastructure", revision: "r2", result: "fixture", failures: [] }],
		};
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
		const packetFile = path.join(f.root, "packet.json"),
			observedFile = path.join(f.root, "observed.json");
		await human(["inspect", prepared.reviewId, packetFile]);
		await fs.writeFile(observedFile, JSON.stringify(draft), { mode: 0o600 });
		const decisionFile = path.join(f.root, "decision.json");
		await promisify(execFile)(
			python,
			[
				"-I",
				process.env.INFRASTRUCTURE_QUALIFICATION_SCRIPT ??
					path.resolve("../../agents/infrastructure-planner/tests/eval/run_fixture_evals.py"),
				"--packet",
				packetFile,
				"--observed",
				observedFile,
				"--evidence-directory",
				evidenceDirectory,
				"--output",
				decisionFile,
				"--code-revision",
				codeRevision,
			],
			{ timeout: 30000 },
		);
		const decision = JSON.parse(await fs.readFile(decisionFile, "utf8"));
		assert.equal(decision.status, "passed");
		assert.equal(decision.professionalAcceptance, false);
		await fs.writeFile(
			settingsFile,
			JSON.stringify({
				schemaVersion: "0.1.0",
				pythonExecutable: python,
				evidenceDirectory,
				policyFile: path.join(evidenceDirectory, "policy.json"),
				codeRevision,
				caseId: "control_base",
			}),
			{ mode: 0o600 },
		);
		const reasonFile = path.join(f.root, "reason.json");
		await fs.writeFile(
			reasonFile,
			JSON.stringify({
				reason: "Reviewed exact synthetic cited packet and declared scope; no operational approval",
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
