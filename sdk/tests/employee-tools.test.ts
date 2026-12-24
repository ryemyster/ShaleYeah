import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { ReviewError } from "../src/employee-review.js";
import { createEmployeeToolAnswer } from "../src/employee-tools.js";

class RoleError extends Error {
	constructor(public readonly code: string) {
		super(`Role blocked: ${code}`);
	}
}
const role = { refuse: (code: string) => new RoleError(code), safe: [RoleError] };
const answer = createEmployeeToolAnswer(role);
const failing = (error: unknown) => answer(undefined, () => Promise.reject(error));

test("a refusal says why, in a code that is safe to show", async () => {
	assert.deepEqual(await answer(undefined, async () => 7), { success: true, analysis: 7 });
	for (const [error, code, type] of [
		[new RoleError("stale_source"), "stale_source", "user_action"],
		[new RoleError("authority_denied"), "authority_denied", "auth_required"],
		[new RoleError("source_unavailable"), "source_unavailable", "retryable"],
		[new ReviewError("approval_required"), "approval_required", "user_action"],
		[z.string().safeParse(1).error, "invalid_arguments", "user_action"],
		[new Error("/private/path and a secret"), "verification_unavailable", "retryable"],
	] as const) {
		const refused = await failing(error);
		assert.ok(!refused.success);
		assert.deepEqual([refused.blocker, refused.error_type], [{ code }, type]);
		assert.ok(!JSON.stringify(refused).includes("private/path"));
	}
});

test("a slow tool is stopped, and its work with it", async () => {
	let stopped = false;
	const slow = createEmployeeToolAnswer({ ...role, timeoutMs: 5 });
	const refused = await slow(undefined, (signal) => {
		signal.addEventListener("abort", () => {
			stopped = true;
		});
		return new Promise(() => {});
	});
	assert.ok(!refused.success && refused.blocker.code === "timeout" && stopped);
	for (const timeoutMs of [0, 1.5, 120_001])
		assert.throws(() => createEmployeeToolAnswer({ ...role, timeoutMs }), { code: "configuration" });
});

test("a cancelled request throws, before and during the work", async () => {
	const controller = new AbortController();
	const running = answer(controller.signal, () => new Promise(() => {}));
	controller.abort();
	await assert.rejects(running, { code: "cancelled" });
	await assert.rejects(
		answer(controller.signal, () => assert.fail("started")),
		{ code: "cancelled" },
	);
});
