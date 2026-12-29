import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { loadInfrastructureBinding } from "../src/configuration.js";
import { improvementStep } from "./fixtures/improvement.js";
import { localBindingFixture } from "./fixtures/local-binding.js";
import { python, reviewCandidate } from "./fixtures/qualification.js";

const CORRECTION = "Quote the words that state the available capacity";

/** One task whose reviewer asks for a change. Returns the private packet that the reviewer inspects. */
async function correctedTask(taskId: string) {
	const f = await localBindingFixture({ liveClock: true, taskId });
	const binding = await loadInfrastructureBinding(f.file);
	const human = (...args: string[]) =>
		promisify(execFile)(process.execPath, [path.resolve("examples/review.mjs"), ...args], {
			env: { PATH: process.env.PATH ?? "", INFRASTRUCTURE_CONFIG_FILE: f.file },
			timeout: 30000,
		});
	const { policy } = f.config.review;
	const reference = { id: taskId, revision: "r1" };
	const draft = await binding.service.draft(reference, f.proposal, "r1", binding.localPrincipal);
	const candidate = reviewCandidate(draft, policy);
	const prepared = await binding.reviewWorkflow!.prepare(candidate, binding.localPrincipal, null);
	const reason = path.join(f.root, "reason.txt"),
		measured = path.join(f.root, "measured.json"),
		packet = path.join(f.root, "changes.json");
	await fs.writeFile(reason, CORRECTION, { mode: 0o600 });
	await fs.writeFile(measured, JSON.stringify({ humanReviewSeconds: 90, corrections: 1 }), { mode: 0o600 });
	await human("decide", prepared.reviewId, prepared.packetDigest, "request_changes", reason, measured);
	await human("inspect", prepared.reviewId, packet);
	binding.close();
	return { f, packet, scope: draft.work.scope };
}

test("the same correction on two tasks becomes advice only after the reviewer approves it", async () => {
	const tasks = [await correctedTask("task.first"), await correctedTask("task.second")];
	try {
		const [{ f, scope }] = tasks;
		const corrections = tasks.map(({ packet }) => packet);
		const result = await improvementStep(python, f.root, {
			scope,
			reviewer: "human-infrastructure-reviewer",
			corrections,
		});
		assert.deepEqual(result, { lesson: CORRECTION });
	} finally {
		for (const { f } of tasks) await f.close();
	}
});
