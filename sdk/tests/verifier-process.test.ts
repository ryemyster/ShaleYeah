import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { runVerifier } from "../src/verifier-process.js";

const directory = mkdtempSync(path.join(tmpdir(), "verifier-"));
after(() => rmSync(directory, { recursive: true, force: true }));
const program = (name: string, body: string) => {
	const file = path.join(directory, name);
	writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o700 });
	return file;
};
const run = (file: string, input?: string) => runVerifier(file, [], { name: "check", cwd: directory, input });

test("a check that needs no input gets no channel, so exiting at once cannot lose its answer", async () => {
	// Without input, standard input is the null device. Before, it was a channel that a fast check broke.
	const quick = program("quick", `[ -c /dev/stdin ] || exit 1\necho '{"status":"passed"}'`);
	assert.deepEqual(await run(quick), { status: "passed" });
});

test("input still arrives, and a fault is never an answer", async () => {
	assert.deepEqual(await run(program("echo", "cat"), '{"asked":true}'), { asked: true });
	await assert.rejects(run(program("fails", `echo '{"status":"passed"}'; exit 3`)), { code: "check_blocked" });
	await assert.rejects(run(program("prose", "echo looks good")), { code: "check_invalid" });
	await assert.rejects(run(path.join(directory, "missing")), { code: "check_unavailable" });
});
