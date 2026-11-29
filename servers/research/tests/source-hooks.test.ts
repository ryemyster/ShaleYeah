import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { createResearchSnapshotHook } from "../src/source-hooks.js";
import { now, researchFixture, scope, who } from "./fixtures/research.js";

function fixture() {
	const f = researchFixture(),
		source = structuredClone(f.fetched("evidence.corpus"));
	source.artifact.sourceKind = "internal-api";
	source.artifact.adapterRef = { id: "normalized-research-snapshot", version: "0.1.0" };
	const grant = {
		subjectId: who.subjectId,
		scope,
		taskRevision: "r1",
		sourceIds: [source.artifact.artifact.id],
		operations: ["read", "export"],
		expiresAt: "2026-11-29T13:00:00Z",
		revoked: false,
	};
	const calls: string[] = [];
	const settings = {
		scope,
		taskRevision: "r1",
		currentGrant: async () => grant,
		credentialRef: "secret:operator-snapshot",
		resolveCredential: async () => {
			calls.push("credential");
			return "synthetic-secret-value";
		},
		readSnapshot: async () => {
			calls.push("read");
			return source;
		},
		contentGuard: async () => true,
		audit: async (event: { stage: string }) => {
			calls.push(event.stage);
		},
		maxBytes: 100000,
		maxAgeSeconds: 86400,
		clock: () => now,
	};
	return { ...f, source, grant, calls, settings, hook: createResearchSnapshotHook(settings) };
}

test("installed normalized public/internal snapshots retain exact bytes and source identities under current rights", async () => {
	const f = fixture(),
		reference = f.current.corpusSourceRef;
	const result = await f.hook(reference, who, "export");
	assert.deepEqual(result.artifact, f.source.artifact);
	assert.deepEqual(result.bytes, f.source.bytes);
	assert.notEqual(result.bytes, f.source.bytes);
	assert.deepEqual(f.calls, ["started", "credential", "read", "succeeded"]);
	f.source.artifact.sourceKind = "public-download";
	assert.equal((await f.hook(reference, who, "read")).artifact.sourceKind, "public-download");
});

test("denied rights never resolve credentials or read snapshots", async () => {
	for (const change of [
		(f: ReturnType<typeof fixture>) => {
			f.grant.revoked = true;
		},
		(f: ReturnType<typeof fixture>) => {
			f.grant.sourceIds = [];
		},
		(f: ReturnType<typeof fixture>) => {
			f.grant.operations = ["read"];
		},
		(f: ReturnType<typeof fixture>) => {
			f.grant.expiresAt = "2026-11-23T23:00:00Z";
		},
	]) {
		const f = fixture();
		change(f);
		await assert.rejects(() => f.hook(f.current.corpusSourceRef, who, "export"));
		assert.ok(!f.calls.includes("credential") && !f.calls.includes("read"));
	}
});

test("stale, forged, cross-scope, wrong adapter and credential-bearing snapshots fail closed", async () => {
	for (const change of [
		(f: ReturnType<typeof fixture>) => {
			f.source.bytes = Buffer.from("forged");
		},
		(f: ReturnType<typeof fixture>) => {
			f.source.artifact.scope.customerId = "other";
		},
		(f: ReturnType<typeof fixture>) => {
			f.source.artifact.evidence.asOf = "2025-01-01T00:00:00Z";
		},
		(f: ReturnType<typeof fixture>) => {
			f.source.artifact.retrievedAt = "2026-12-01T00:00:00Z";
		},
		(f: ReturnType<typeof fixture>) => {
			f.source.artifact.adapterRef.id = "unqualified-vendor-mapping";
		},
		(f: ReturnType<typeof fixture>) => {
			f.source.artifact.accessNotes = "synthetic-secret-value";
		},
	]) {
		const f = fixture();
		change(f);
		await assert.rejects(
			() => f.hook(f.current.corpusSourceRef, who, "read"),
			(error: unknown) => error instanceof Error && !error.message.includes("synthetic-secret-value"),
		);
		assert.ok(!f.calls.includes("succeeded"));
	}
});

test("revocation during retrieval, aborted work and unavailable audit cannot deliver a snapshot", async () => {
	const f = fixture();
	const hook = createResearchSnapshotHook({
		...f.settings,
		readSnapshot: async () => {
			f.grant.revoked = true;
			return f.source;
		},
	});
	await assert.rejects(() => hook(f.current.corpusSourceRef, who, "read"));
	const controller = new AbortController();
	controller.abort();
	await assert.rejects(() => f.hook(f.current.corpusSourceRef, who, "read", controller.signal));
	const audit = createResearchSnapshotHook({
		...f.settings,
		audit: async () => {
			throw new Error("private-failure");
		},
	});
	await assert.rejects(
		() => audit(f.current.corpusSourceRef, who, "read"),
		(error: unknown) => error instanceof Error && !error.message.includes("private-failure"),
	);
});

test("a resolved API credential encoded in JSON is blocked before successful snapshot delivery", async () => {
	const f = fixture();
	const credential = "synthetic-secret-value";
	const escaped = Array.from(credential)
		.map((char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`)
		.join("");
	f.source.bytes = Buffer.from(`{"value":"${escaped}"}`);
	const hash = createHash("sha256").update(f.source.bytes).digest("hex");
	f.source.artifact.evidence.hash.value = hash;
	f.source.artifact.evidence.revision = hash;
	f.source.artifact.artifact.revision = hash;
	f.source.artifact.artifact.uri = `urn:sha256:${hash}`;
	f.source.artifact.byteLength = f.source.bytes.byteLength;
	await assert.rejects(f.hook({ id: f.source.artifact.artifact.id, revision: hash }, who, "read"), /unsafe_content/);
	assert.ok(!f.calls.includes("succeeded"));
});

test("a URI-encoded API credential is denied even beside an unrelated percent sign", async () => {
	const f = fixture();
	const encoded = Array.from("synthetic-secret-value")
		.map((char) => `%${char.charCodeAt(0).toString(16)}`)
		.join("");
	f.source.bytes = Buffer.from(
		JSON.stringify({ note: "25% reported", url: `https://example.org/?api_key=${encoded}` }),
	);
	const hash = createHash("sha256").update(f.source.bytes).digest("hex");
	f.source.artifact.evidence.hash.value = hash;
	f.source.artifact.evidence.revision = hash;
	f.source.artifact.artifact.revision = hash;
	f.source.artifact.artifact.uri = `urn:sha256:${hash}`;
	f.source.artifact.byteLength = f.source.bytes.byteLength;
	await assert.rejects(f.hook({ id: f.source.artifact.artifact.id, revision: hash }, who, "read"), /unsafe_content/);
	assert.ok(!f.calls.includes("succeeded"));
});
