import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { promisify } from "node:util";
import { z } from "zod";
import { openSourceImport, sourceImportFields } from "../src/source-import.js";

const scope = { customerId: "operator", assetId: "asset", taskId: "task.import", employeeId: "importer" };
const usagePolicy = { id: "policy.public-data", version: "r1" };
const source = (id: string, asOf: string) => ({
	sourceKind: "public-download",
	format: "csv",
	locator: `https://data.example/files/${id}.csv`,
	jurisdiction: "US",
	units: [],
	accessNotes: "Public download",
	licenseNotes: `Licence of ${id}`,
	evidence: {
		id,
		uri: `https://data.example/files/${id}.csv`,
		hash: { algorithm: "sha256", value: "a".repeat(64) },
		revision: "r1",
		asOf,
		accessClassification: "public",
		usagePolicy,
	},
});

async function prepared(t: TestContext) {
	const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "source-import-")));
	t.after(() => fs.rm(root, { recursive: true, force: true }));
	const config = {
		version: "0.1.0",
		qualification: "fixture",
		directory: path.join(root, "state"),
		auditFile: path.join(root, "state", "import.jsonl"),
		correlation: { runId: "import.fixture", traceId: "a".repeat(32) },
		localOperator: { uid: process.getuid!(), subjectId: "operator" },
		sensitiveFiles: [] as string[],
		outputFile: path.join(root, "kept.csv"),
		connectorConfiguration: {
			contractVersion: "0.2.0",
			manifest: {
				contractVersion: "0.2.0",
				kind: "data-connector-manifest",
				id: "connector.publisher",
				revision: "r1",
				owner: { customerId: scope.customerId, employeeId: scope.employeeId },
				sourceKinds: ["public-download"],
				formats: ["csv"],
				allowedOperations: ["fetch"],
				requiredScopes: ["source:read"],
				limits: { maxBytes: 1000, maxAgeSeconds: 86400, timeoutMs: 1000 },
			},
			transport: { ref: { id: "https", version: "0.1.0" }, settings: {} },
			auth: null,
			scope,
			taskRevision: "r1",
			grant: {
				subjectId: "operator",
				scope,
				taskRevision: "r1",
				connectorId: "connector.publisher",
				sourceIds: ["first", "second"],
				operations: ["fetch"],
				requiredScopes: ["source:read"],
				usagePolicy,
				expiresAt: "2026-10-20T00:00:00Z",
				revoked: false,
			},
			sources: [source("first", "2026-10-01T00:00:00Z"), source("second", "2026-10-09T00:00:00Z")],
		},
	};
	const file = path.join(root, "import.json");
	const write = () => fs.writeFile(file, JSON.stringify(config), { mode: 0o600 });
	await write();
	const open = () =>
		openSourceImport(file, {
			producer: "fixture-import",
			schema: z.object({ ...sourceImportFields, outputFile: z.string() }).strict(),
			output: ({ outputFile }) => ({ id: "evidence.kept", file: outputFile }),
			// Stands in for the connector runtime, which asks for the grant and writes the audit in the same way.
			createRuntime: (_connector, { currentGrant, audit }) => ({
				request: (sourceId: string) => sourceId,
				async fetch(sourceId: string, who) {
					await audit({ stage: "authorize", sourceId });
					return { sourceId, who, revoked: (await currentGrant()).revoked };
				},
			}),
		});
	return { root, config, write, open };
}
const kept = { text: "a,b\n1,2\n", format: "csv", units: [] } as const;

test("the entry says what was kept, from which terms, and as of the newest source", async (t) => {
	const p = await prepared(t);
	const { fetch, save } = await p.open();
	const { who, revoked } = await fetch("first");
	assert.deepEqual([who.subjectId, who.scopes, revoked], ["operator", ["source:read", "source:read"], false]);
	assert.match(await fs.readFile(p.config.auditFile, "utf8"), /"id":"first"/);
	const entry = await save({ ...kept, units: [] });
	assert.equal(entry.evidence.asOf, "2026-10-09T00:00:00Z");
	assert.equal(entry.licenseNotes, "Licence of first; Licence of second");
	assert.deepEqual([entry.locator, entry.accessNotes, entry.jurisdiction], ["kept.csv", "Public download", "US"]);
	assert.equal((await fs.stat(p.config.outputFile)).mode & 0o777, 0o600);
	await assert.rejects(save({ ...kept, units: [] }), { code: "output_exists" });
});

test("a grant that is withdrawn between two files counts at once, and any other change stops the import", async (t) => {
	const p = await prepared(t);
	const { fetch } = await p.open();
	p.config.connectorConfiguration.grant.revoked = true;
	await p.write();
	assert.equal((await fetch("second")).revoked, true);
	p.config.outputFile = path.join(p.root, "elsewhere.csv");
	await p.write();
	await assert.rejects(fetch("second"), { code: "configuration_changed" });
});

test("a secret, a missing folder, another account, a relative path or mixed terms stop the import", async (t) => {
	const p = await prepared(t);
	const secret = path.join(p.root, "secret");
	await fs.writeFile(secret, "synthetic-secret-value", { mode: 0o600 });
	p.config.sensitiveFiles = [secret];
	await p.write();
	const { save } = await p.open();
	await assert.rejects(save({ ...kept, text: "synthetic-secret-value", units: [] }), { code: "unsafe_content" });
	await assert.rejects(fs.stat(p.config.outputFile));

	p.config.outputFile = path.join(p.root, "missing", "kept.csv");
	await p.write();
	await assert.rejects((await p.open()).save({ ...kept, units: [] }), { code: "storage_policy" });
	p.config.outputFile = "kept.csv";
	await p.write();
	await assert.rejects(p.open(), { code: "configuration" });
	p.config.outputFile = path.join(p.root, "kept.csv");
	p.config.localOperator.uid += 1;
	await p.write();
	await assert.rejects(p.open(), { code: "access_denied" });
	p.config.localOperator.uid -= 1;
	p.config.connectorConfiguration.sources[1].evidence.accessClassification = "restricted";
	await p.write();
	await assert.rejects(p.open(), { code: "configuration" });
});

test("the command prints the entry, or only the code of what stopped it", async () => {
	const module = JSON.stringify(new URL("../src/source-import.ts", import.meta.url).href);
	const run = (body: string, env = {}) =>
		promisify(execFile)(
			process.execPath,
			[
				"--import",
				"tsx",
				"--input-type=module",
				"-e",
				`import { runSourceImport } from ${module}; await runSourceImport("FIXTURE", ${body});`,
			],
			{ env: { ...process.env, ...env } },
		);
	const settings = { FIXTURE_IMPORT_FILE: "/private/import.json" };
	assert.deepEqual(JSON.parse((await run("async (file) => ({ file })", settings)).stdout), {
		file: settings.FIXTURE_IMPORT_FILE,
	});
	const failure = 'async () => { throw Object.assign(new Error("secret detail"), { code: "stale_evidence" }); }';
	await assert.rejects(run(failure, settings), { code: 1, stderr: "Import stopped: stale_evidence\n" });
	await assert.rejects(run("async () => ({})"), { stderr: "Import stopped: configuration\n" });
});
