import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { autonomyConfigSchema, createAutonomyOptions } from "../dist/autonomy-options.js";

async function folder() {
	const root = await fs.mkdtemp(path.join(os.tmpdir(), "autonomy-options-"));
	return { root, file: (name: string) => path.join(root, name), close: () => fs.rm(root, { recursive: true }) };
}
const approval = { reviewId: "review.1", policy: { id: "routine", revision: "r1" } };

test("without settings there is no autonomy at all", () => {
	assert.equal(
		createAutonomyOptions(undefined, async () => []),
		undefined,
	);
});

test("the stop switch is read each time, and one that others can read counts as unreadable", async () => {
	const f = await folder();
	try {
		const stopFile = f.file("stop.json");
		const config = autonomyConfigSchema.parse({ ownerIds: ["human-owner"], stopFile });
		const options = createAutonomyOptions(config, async () => config.ownerIds);
		await assert.rejects(async () => options?.stop());
		await fs.writeFile(stopFile, '{"stopAll":false}', { mode: 0o600 });
		assert.deepEqual(await options?.stop(), { stopAll: false });
		await fs.writeFile(stopFile, '{"stopAll":true}');
		assert.deepEqual(await options?.stop(), { stopAll: true });
		await fs.chmod(stopFile, 0o644);
		await assert.rejects(async () => options?.stop());
		assert.deepEqual([options?.scorecard, options?.notify], [undefined, undefined]);
	} finally {
		await f.close();
	}
});

test("each approval is added to the owner's private file, and never through a link or a file for others", async () => {
	const f = await folder();
	try {
		const notifyFile = f.file("told.jsonl");
		const config = autonomyConfigSchema.parse({ ownerIds: ["human-owner"], stopFile: f.file("stop"), notifyFile });
		const notify = createAutonomyOptions(config, async () => config.ownerIds)?.notify;
		await notify?.(approval);
		await notify?.(approval);
		const written = await fs.open(notifyFile);
		const lines = (await written.readFile("utf8")).trim().split("\n");
		assert.equal((await written.stat()).mode & 0o777, 0o600);
		await written.close();
		assert.equal(lines.length, 2);
		const { at, ...told } = JSON.parse(lines[0]);
		assert.deepEqual(told, approval);
		assert.ok(Date.parse(at));
		await fs.chmod(notifyFile, 0o644);
		await assert.rejects(async () => notify?.(approval), /notification_unavailable/);
		await fs.rename(notifyFile, f.file("elsewhere"));
		await fs.symlink(f.file("elsewhere"), notifyFile);
		await assert.rejects(async () => notify?.(approval));
	} finally {
		await f.close();
	}
});

test("settings without an owner, or with an unknown field, are refused", () => {
	for (const bad of [
		{ stopFile: "/stop" },
		{ ownerIds: [], stopFile: "/stop" },
		{ ownerIds: ["human-owner"] },
		{ ownerIds: ["human-owner"], stopFile: "/stop", enabled: true },
	])
		assert.equal(autonomyConfigSchema.safeParse(bad).success, false);
});
