import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { SourceAccessError } from "@shaleyeah/connectors";
import { credentialResolverFromConfig } from "@shaleyeah/sdk";
import { createFileSourceAudit, loadSourceBinding, readPrivateSourceConfig } from "../src/source-config.js";
import { sourceConfig } from "./fixtures/source-config.mjs";

test("private source bootstrap rejects missing, shared, linked, malformed and oversized configuration", async () => {
	const directory = await fs.mkdtemp(path.join(os.tmpdir(), "geowiz-source-config-"));
	const file = path.join(directory, "sources.json");
	try {
		await assert.rejects(readPrivateSourceConfig(file));
		await fs.writeFile(file, "{}", { mode: 0o644 });
		await assert.rejects(readPrivateSourceConfig(file), SourceAccessError);
		await fs.chmod(file, 0o600);
		await fs.symlink(file, path.join(directory, "linked"));
		await assert.rejects(readPrivateSourceConfig(path.join(directory, "linked")));
		await fs.link(file, path.join(directory, "hardlinked"));
		await assert.rejects(readPrivateSourceConfig(file));
		await fs.unlink(path.join(directory, "hardlinked"));
		await fs.writeFile(file, "invalid-json");
		await assert.rejects(readPrivateSourceConfig(file), SourceAccessError);
		await fs.writeFile(file, " ".repeat(65537));
		await assert.rejects(readPrivateSourceConfig(file), SourceAccessError);
	} finally {
		await fs.rm(directory, { recursive: true, force: true });
	}
});

test("private source binding reloads revocations and audit failures stop publication", async () => {
	const directory = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "geowiz-source-grant-")));
	const file = path.join(directory, "sources.json");
	const auditFile = path.join(directory, "audit.jsonl");
	const sample = new URL("sample-files/sample.las", import.meta.url).pathname;
	const config = await sourceConfig(sample, { subjectId: "operator", customerId: "fixture", employeeId: "geologist" });
	await fs.writeFile(file, JSON.stringify(config), { mode: 0o600 });
	try {
		assert.deepEqual(await readPrivateSourceConfig(file), config);
		const { runtime, principal } = await loadSourceBinding(file, createFileSourceAudit(auditFile));
		const request = runtime.request(config.sources[0].evidence.id);
		await runtime.fetch(request, principal);
		const events = (await fs.readFile(auditFile, "utf8"))
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line));
		assert.equal(events.at(-1).stage, "retrieved");
		assert.equal(events.at(-1).contentHash, config.sources[0].evidence.hash.value);
		assert.equal((await fs.stat(auditFile)).mode & 0o777, 0o600);
		const asOf = config.sources[0].evidence.asOf;
		config.sources[0].evidence.asOf = new Date(Date.parse(asOf) - 1000).toISOString();
		await fs.writeFile(file, JSON.stringify(config));
		await assert.rejects(runtime.fetch(request, principal), { code: "revision_mismatch" });
		config.sources[0].evidence.asOf = asOf;
		await fs.writeFile(file, JSON.stringify(config));
		config.grant.revoked = true;
		await fs.writeFile(file, JSON.stringify(config));
		await assert.rejects(runtime.fetch(request, principal), SourceAccessError);
		config.grant.revoked = false;
		config.manifest.revision = "r2";
		await fs.writeFile(file, JSON.stringify(config));
		await assert.rejects(runtime.fetch(request, principal), SourceAccessError);
		config.manifest.revision = "r1";
		await fs.writeFile(file, JSON.stringify(config));
		await fs.chmod(auditFile, 0o644);
		await assert.rejects(runtime.fetch(request, principal), SourceAccessError);
	} finally {
		await fs.rm(directory, { recursive: true, force: true });
	}
});

test("a source credential resolves as the source's own employee and is audited without its value", async () => {
	const directory = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "geowiz-source-credential-")));
	const inside = (name: string) => path.join(directory, name);
	const sample = new URL("sample-files/sample.las", import.meta.url).pathname;
	const config = await sourceConfig(sample, { subjectId: "operator", customerId: "fixture", employeeId: "geologist" });
	const load = async (credentialRef: string) => {
		await fs.writeFile(inside("sources.json"), JSON.stringify({ ...config, credentialRef }), { mode: 0o600 });
		const credentials = await credentialResolverFromConfig(inside("credentials.json"));
		return loadSourceBinding(inside("sources.json"), createFileSourceAudit(inside("audit.jsonl")), credentials);
	};
	try {
		await fs.writeFile(inside("key"), "source-key-fixture-value\n", { mode: 0o600 });
		await fs.writeFile(
			inside("credentials.json"),
			JSON.stringify({ version: "0.1.0", auditFile: inside("credential-audit.jsonl") }),
			{ mode: 0o600 },
		);
		const allowed = await load(`file:${inside("key")}`);
		const request = allowed.runtime.request(config.sources[0].evidence.id);
		await allowed.runtime.fetch(request, allowed.principal);
		const denied = await load("secret:vault/fixture/another-employee/source");
		await assert.rejects(denied.runtime.fetch(request, denied.principal), SourceAccessError);
		const audit = await fs.readFile(inside("credential-audit.jsonl"), "utf8");
		const events = audit
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line));
		assert.deepEqual(
			events.map((event) => [event.purpose, event.outcome]),
			[
				["source", "resolved"],
				["source", "denied"],
			],
		);
		assert.ok(!audit.includes("source-key-fixture-value"));
	} finally {
		await fs.rm(directory, { recursive: true, force: true });
	}
});

test("a 0.2.0 file that selects the file transport and static key gives the same LAS evidence", async () => {
	const directory = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "geowiz-source-v2-")));
	const inside = (name: string) => path.join(directory, name);
	const sample = new URL("sample-files/sample.las", import.meta.url).pathname;
	const old = await sourceConfig(sample, { subjectId: "operator", customerId: "fixture", employeeId: "geologist" });
	const { adapterRef, workspaceRoot, credentialRef: _none, ...shared } = old;
	const selected = {
		...shared,
		contractVersion: "0.2.0",
		manifest: { ...shared.manifest, contractVersion: "0.2.0" },
		transport: { ref: adapterRef, settings: { workspaceRoot } },
		auth: { ref: { id: "static-key", version: "0.1.0" }, credentialRef: `file:${inside("key")}`, settings: {} },
	};
	const fetchWith = async (config: unknown) => {
		await fs.writeFile(inside("sources.json"), JSON.stringify(config), { mode: 0o600 });
		const credentials = await credentialResolverFromConfig(inside("credentials.json"));
		const binding = await loadSourceBinding(inside("sources.json"), async () => {}, credentials);
		const request = binding.runtime.requestForPath(sample);
		const { artifact } = await binding.runtime.fetch(request, binding.principal);
		return { ...artifact, retrievedAt: null };
	};
	try {
		await fs.writeFile(inside("key"), "source-key-fixture-value\n", { mode: 0o600 });
		await fs.writeFile(inside("credentials.json"), JSON.stringify({ version: "0.1.0" }), { mode: 0o600 });
		assert.deepEqual(await fetchWith(selected), await fetchWith(old));
		await assert.rejects(
			fetchWith({ ...selected, transport: { ref: { id: "not-installed", version: "0.1.0" }, settings: {} } }),
			{ code: "unsupported_capability" },
		);
	} finally {
		await fs.rm(directory, { recursive: true, force: true });
	}
});
