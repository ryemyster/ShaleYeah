import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import type { TaskAssignment } from "@shaleyeah/contracts";
import { createBoundSourceReader } from "../src/bound-source.js";

const text = '{"rate": 90}';
const bytes = Buffer.from(text);
const hash = createHash("sha256").update(bytes).digest("hex");
const scope = { customerId: "operator", assetId: "asset", taskId: "task", employeeId: "analyst" };
const reference = { id: "evidence.one", revision: hash, uri: `urn:sha256:${hash}` };
const task = { id: "task", revision: "r1", scope } as TaskAssignment;
const who = { subjectId: "run", customerId: "operator", employeeId: "analyst", scopes: ["role:read"] };
const artifact = {
	contractVersion: "0.2.0",
	kind: "source-artifact",
	scope,
	taskRevision: "r1",
	artifact: reference,
	evidence: {
		id: "evidence.one",
		revision: hash,
		uri: "urn:one",
		hash: { algorithm: "sha256", value: hash },
		asOf: "2026-01-02T00:00:00Z",
		accessClassification: "restricted",
		usagePolicy: { id: "policy.data", version: "r1" },
	},
	connectorRef: { id: "connector.operator", revision: "r1" },
	adapterRef: { id: "operator-file", version: "0.1.0" },
	sourceKind: "operator-file",
	retrievedAt: "2026-01-02T12:00:00Z",
	format: "json",
	parserRef: { id: "json", version: "1" },
	jurisdiction: "US-TX",
	units: [],
	byteLength: bytes.byteLength,
	accessNotes: "Operator only",
	licenseNotes: "Synthetic",
	revisionOrigin: "operator-declared",
};
type Role = Parameters<typeof createBoundSourceReader>[0];
const reader = (change: Partial<Role> = {}) =>
	createBoundSourceReader({
		fetchSource: async () => ({ artifact, bytes }),
		contentGuard: async () => true,
		maxSourceAgeSeconds: 86400,
		formats: ["json"],
		scopes: ["role:read"],
		refuse: (code) => Object.assign(new Error(code), { code }),
		clock: () => new Date("2026-01-02T12:00:00Z"),
		...change,
	});

test("the exact source of the task is returned, in a copy that its owner cannot change", async () => {
	const shared = Uint8Array.from(bytes);
	const read = reader({ fetchSource: async () => ({ artifact, bytes: shared }) });
	const source = await read(reference, task, who, "read");
	shared.fill(0);
	assert.equal(source.text, text);
	assert.equal(Buffer.from(source.bytes).toString(), text);
	assert.equal(source.source.artifact.id, "evidence.one");
});

for (const [name, change, code] of [
	[
		"other bytes",
		{ fetchSource: async () => ({ artifact, bytes: Buffer.from('{"rate": 91}') }) },
		"source_binding_mismatch",
	],
	["a format that the role does not read", { formats: ["csv"] }, "source_binding_mismatch"],
	["a missing scope", { scopes: ["role:read", "source:read"] }, "access_denied"],
	["a secret in the text", { contentGuard: async (value: string) => value !== text }, "unsafe_content"],
	["a secret in the description", { contentGuard: async (value: string) => value === text }, "unsafe_content"],
	["an old source", { maxSourceAgeSeconds: 60 }, "stale_source"],
	["a source from the future", { clock: () => new Date("2026-01-01T00:00:00Z") }, "stale_source"],
] as [string, Partial<Role>, string][])
	test(`${name} is refused`, async () => {
		await assert.rejects(reader(change)(reference, task, who, "read"), { code });
	});

test("another source, customer or employee and a cancelled call are refused", async () => {
	const read = reader();
	await assert.rejects(read({ ...reference, id: "evidence.two" }, task, who, "read"), {
		code: "source_binding_mismatch",
	});
	for (const other of [{ customerId: "somebody" }, { employeeId: "somebody" }])
		await assert.rejects(read(reference, task, { ...who, ...other }, "read"), { code: "access_denied" });
	await assert.rejects(read(reference, task, who, "read", AbortSignal.abort()), { code: "cancelled" });
	await assert.rejects(read(reference, { ...task, revision: "r2" }, who, "read"));
});
