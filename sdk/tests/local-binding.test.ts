import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { EmployeeEventContext } from "@shaleyeah/contracts/events";
import { z } from "zod";
import { localBindingFields, openLocalRecords } from "../src/local-binding.js";

const SECRET = "synthetic-access-value-only";
const context: EmployeeEventContext = {
	runId: "local-run-1",
	traceId: "1234567890abcdef1234567890abcdef",
	scope: { customerId: "operator-fixture", assetId: "well-fixture", taskId: "task-fixture", employeeId: "reservoir" },
	taskRevision: "r1",
	qualification: "fixture",
};

async function inFolder(run: (root: string, options: Parameters<typeof openLocalRecords>[0]) => Promise<void>) {
	const root = realpathSync(mkdtempSync(path.join(tmpdir(), "employee-local-binding-")));
	const directory = path.join(root, "state");
	const secretFile = path.join(root, "key");
	writeFileSync(secretFile, SECRET, { mode: 0o600 });
	try {
		await run(root, {
			directory,
			auditFile: path.join(directory, "events.jsonl"),
			producer: { id: "fixture", version: "1" },
			context,
			sensitiveFiles: async () => [secretFile],
		});
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

test("records are private, and a secret or private key never passes the content check", async () => {
	await inFolder(async (_root, options) => {
		const { emitter, contentGuard } = await openLocalRecords(options);
		await emitter.emit("source", "started");
		assert.match(readFileSync(options.auditFile, "utf8"), /"eventType":"source"/);
		assert.equal(await contentGuard("oil rate 90 bbl/day"), true);
		assert.equal(await contentGuard(`rate ${SECRET}`), false);
		assert.equal(await contentGuard("-----BEGIN PRIVATE KEY-----"), false);
	});
});

test("the content check asks for the current secrets, and an unreadable one stops it", async () => {
	await inFolder(async (root, options) => {
		const files = [path.join(root, "key")];
		const { contentGuard } = await openLocalRecords({ ...options, sensitiveFiles: async () => files });
		const added = path.join(root, "added");
		writeFileSync(added, "another-access-value", { mode: 0o600 });
		assert.equal(await contentGuard("another-access-value"), true);
		files.push(added);
		assert.equal(await contentGuard("another-access-value"), false);
		chmodSync(added, 0o644);
		await assert.rejects(contentGuard("harmless"));
	});
});

test("the shared fields refuse an unknown setting, and leave the role's own to the server", () => {
	const schema = z.object({ ...localBindingFields, version: z.literal("0.1.0") }).strict();
	const person = { uid: 501, subjectId: "operator" };
	const value = {
		version: "0.1.0",
		sourceAuthority: "operator-attested-export",
		qualification: "fixture",
		directory: "/private/state",
		auditFile: "/private/state/events.jsonl",
		correlation: { runId: "run", traceId: "a".repeat(32) },
		task: {},
		connectorConfiguration: {},
		sourceOperations: ["read"],
		localOperator: person,
		sensitiveFiles: [],
		maxSourceAgeSeconds: 60,
	};
	assert.ok(schema.safeParse(value).success);
	assert.ok(schema.safeParse({ ...value, review: { policy: {}, localReviewer: person } }).success);
	for (const change of [{ approveAutomatically: true }, { sourceOperations: ["write"] }, { localOperator: { uid: 1 } }])
		assert.equal(schema.safeParse({ ...value, ...change }).success, false);
});
