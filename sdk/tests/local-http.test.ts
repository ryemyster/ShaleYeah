import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { type LocalHttpOptions, serveLocalHttp } from "../src/local-http.js";

const TOKEN = "synthetic-access-value-only-0123456789";
const localPrincipal = { subjectId: "run", customerId: "operator", employeeId: "analyst", scopes: ["note:read"] };
const scope = { customerId: "operator", assetId: "well", taskId: "task-1", employeeId: "analyst" };

async function started(
	change: { settings?: object; guarded?: boolean; correlation?: "configured"; fails?: boolean } = {},
) {
	const root = realpathSync(mkdtempSync(path.join(tmpdir(), "local-http-")));
	const write = (name: string, value: unknown) => {
		const file = path.join(root, name);
		writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value), { mode: 0o600 });
		return file;
	};
	mkdirSync(path.join(root, "state"), { mode: 0o700 });
	const accessTokenFile = write("token", TOKEN);
	const noteConfigFile = write("note.json", { sensitiveFiles: change.guarded === false ? [] : [accessTokenFile] });
	const eventConfigFile = write("events.json", {
		version: "0.1.0",
		context: { runId: "run", traceId: "a".repeat(32), scope, taskRevision: "r1", qualification: "fixture" },
		producer: { id: "note", version: "1" },
		jsonlFile: path.join(root, "state", "events.jsonl"),
		required: true,
		timeoutMs: 1000,
	});
	const file = write("http.json", {
		noteConfigFile,
		accessTokenFile,
		eventConfigFile,
		dataPath: path.join(root, "state"),
		...change.settings,
	});
	const seen: { options?: LocalHttpOptions; loaded: string[]; closed: number; started: number; errors: string[] } = {
		loaded: [],
		closed: 0,
		started: 0,
		errors: [],
	};
	const server = await serveLocalHttp(
		{
			name: "Note",
			settings: "NOTE",
			configFile: "noteConfigFile",
			access: "access.analyst",
			connectionScope: "note:read",
			toolScopes: { "note:read": ["read_note", "list_notes"], "note:review": ["prepare_review"] },
			correlation: change.correlation,
			load: async (name) => {
				seen.loaded.push(name);
				return { localPrincipal, extra: "kept", close: () => void seen.closed++ };
			},
			create: (options) => {
				seen.options = options;
				assert.equal(options.extra, "kept");
				return {
					initialize: async () => {
						if (change.fails) throw new Error(`port in use ${TOKEN}`);
						seen.started++;
					},
					stop: async () => {},
				};
			},
		},
		{ NOTE_HTTP_CONFIG_FILE: file },
		(message) => void seen.errors.push(message),
	);
	const exitCode = process.exitCode;
	process.exitCode = undefined;
	rmSync(root, { recursive: true, force: true });
	return { server, seen, exitCode };
}

test("a launcher opens one private address for the enrolled employee, with a scope for every tool", async () => {
	const { server, seen, exitCode } = await started();
	assert.equal(exitCode, undefined);
	const access = seen.options?.http.access;
	assert.equal(access?.mode, "local");
	if (access?.mode !== "local") return;
	assert.deepEqual(access.principal, localPrincipal);
	assert.equal(access.accessToken, TOKEN);
	assert.deepEqual([access.bindHost, access.allowedHosts, access.allowedOrigins], ["127.0.0.1", ["127.0.0.1"], []]);
	assert.deepEqual(access.policy, {
		id: "access.analyst",
		version: "r1",
		connectionScopes: ["note:read"],
		toolScopes: { read_note: ["note:read"], list_notes: ["note:read"], prepare_review: ["note:review"] },
		resourceScopes: {},
	});
	assert.ok(seen.options?.events, "every call has to belong to the task's run");
	assert.equal(seen.started, 1);
	await server?.close();
	assert.equal(seen.closed, 1);
});

test("a server for clients without event data asks for it only when its settings say so", async () => {
	const open = await started({ correlation: "configured" });
	assert.equal(open.seen.options?.events, undefined);
	const strict = await started({ correlation: "configured", settings: { requireCorrelation: true } });
	assert.ok(strict.seen.options?.events);
});

test("nothing starts when the token could leak or a setting is wrong, and the message names no value", async () => {
	const unguarded = await started({ guarded: false });
	assert.deepEqual([unguarded.exitCode, unguarded.seen.loaded, unguarded.server], [1, [], undefined]);
	const broken = await started({ fails: true });
	assert.deepEqual([broken.exitCode, broken.seen.closed, broken.server], [1, 1, undefined]);
	for (const { seen } of [unguarded, broken]) {
		assert.match(seen.errors.join(), /^Note HTTP startup blocked/);
		assert.ok(!seen.errors.join().includes(TOKEN));
	}
});
