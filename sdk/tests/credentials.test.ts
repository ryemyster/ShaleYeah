/**
 * One owner-scoped credential resolver for model, MCP and source credentials (#815).
 * Mirrors the Python resolver; both read contracts/fixtures/credential-parity.json.
 * Adapters run against fakes (Vault HTTP, keychain command, Google metadata server).
 */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
	type CredentialAuditEvent,
	CredentialError,
	connectorCredentialResolver,
	createCredentialResolver,
	fileAdapter,
	gcpIdentityAdapter,
	keychainAdapter,
	parseCredentialReference,
	vaultAdapter,
} from "../src/credentials.js";
import { parseModelProfile } from "../src/model-provider.js";

const parity = JSON.parse(
	await fs.readFile(new URL("../../contracts/fixtures/credential-parity.json", import.meta.url), "utf8"),
) as {
	owner: { customerId: string; employeeId: string };
	cases: { reference: string; parsed?: Record<string, string | null>; error?: string }[];
};
const owner = parity.owner;
const V1 = "vault-secret-value-version-one";
const V2 = "vault-secret-value-version-two";

async function privateFile(t: { after: (fn: () => Promise<void>) => void }, text: string, mode = 0o600) {
	const directory = await fs.mkdtemp(path.join(os.tmpdir(), "credentials-"));
	t.after(() => fs.rm(directory, { recursive: true, force: true }));
	const file = path.join(directory, "secret");
	await fs.writeFile(file, text, { mode });
	await fs.chmod(file, mode);
	return file;
}

for (const item of parity.cases)
	test(`parity: ${item.reference}`, () => {
		if (item.error) {
			assert.throws(
				() => parseCredentialReference(item.reference, owner),
				(error: unknown) =>
					error instanceof CredentialError && error.code === item.error && !error.message.includes(item.reference),
			);
		} else assert.deepEqual(parseCredentialReference(item.reference, owner), item.parsed);
	});

function vaultFake() {
	const state = { versions: [V1] as string[], calls: 0, down: false };
	const fetch = async (url: string | URL | Request, init?: RequestInit) => {
		state.calls++;
		if (state.down) throw new TypeError("fetch failed");
		assert.equal((init?.headers as Record<string, string> | undefined)?.["X-Vault-Token"], "vault-token-fixture");
		assert.match(String(url), /\/v1\/secret\/data\/operator-demo\/employee\.geologist\/synthesis$/);
		if (!state.versions.length) return new Response("{}", { status: 404 });
		return Response.json({
			data: {
				data: { value: state.versions.at(-1), apiKey: "field-value-fixture" },
				metadata: { version: state.versions.length, created_time: "2026-12-01T00:00:00Z" },
			},
		});
	};
	return { state, fetch: fetch as typeof globalThis.fetch };
}

test("Vault rotation is picked up after the TTL; revocation and outage fail closed", async (t) => {
	const token = await privateFile(t, "vault-token-fixture\n");
	const fake = vaultFake();
	let now = 1_000_000_000;
	const events: CredentialAuditEvent[] = [];
	const resolver = createCredentialResolver(
		{ vault: vaultAdapter({ address: "http://127.0.0.1:8200", tokenRef: `file:${token}`, fetch: fake.fetch }) },
		{ ttlMs: 60_000, clock: () => now, audit: (event) => void events.push(event) },
	);
	const reference = "secret:vault/operator-demo/employee.geologist/synthesis";
	assert.equal(await resolver.resolve(owner, reference, "synthesis"), V1);
	fake.state.versions.push(V2);
	now += 30_000;
	assert.equal(await resolver.resolve(owner, reference, "synthesis"), V1);
	assert.equal(fake.state.calls, 1);
	now += 31_000;
	const rotated = await resolver.resolveCredential(owner, reference, "synthesis");
	assert.equal(rotated.value, V2);
	assert.equal(rotated.version, "2");
	assert.equal(events[1].cached, true, "each use is attributed to the key version");
	assert.equal(events[1].fingerprint, events[0].fingerprint);
	assert.equal(events[2].rotated, true);
	assert.notEqual(events[0].fingerprint, events[2].fingerprint);
	fake.state.versions = [];
	now += 61_000;
	await assert.rejects(resolver.resolve(owner, reference, "synthesis"), { code: "credential_unavailable" });
	fake.state.down = true;
	now += 61_000;
	await assert.rejects(resolver.resolve(owner, reference, "synthesis"), { code: "credential_unavailable" });
	const serialized = JSON.stringify(events);
	for (const secret of [V1, V2, reference]) assert.ok(!serialized.includes(secret));
	assert.deepEqual(
		events.map((event) => event.outcome),
		["resolved", "resolved", "resolved", "unavailable", "unavailable"],
	);
	assert.equal(
		await createCredentialResolver({
			vault: vaultAdapter({ address: "http://127.0.0.1:8200", tokenRef: `file:${token}`, fetch: vaultFake().fetch }),
		}).resolve(owner, `${reference}#apiKey`, "synthesis"),
		"field-value-fixture",
	);
});

test("cross-owner references, unknown purposes, missing backends and a failing audit sink fail closed", async (t) => {
	const events: CredentialAuditEvent[] = [];
	const fake = vaultFake();
	const token = await privateFile(t, "vault-token-fixture\n");
	const resolver = createCredentialResolver(
		{ vault: vaultAdapter({ address: "http://127.0.0.1:8200", tokenRef: `file:${token}`, fetch: fake.fetch }) },
		{ audit: (event) => void events.push(event) },
	);
	await assert.rejects(
		resolver.resolve(owner, "secret:vault/other-customer/employee.geologist/synthesis", "synthesis"),
		{
			code: "credential_denied",
		},
	);
	await assert.rejects(resolver.resolve(owner, "secret:vault/operator-demo/employee.geologist/synthesis", "billing"), {
		code: "credential_denied",
	});
	await assert.rejects(resolver.resolve(owner, "secret:keychain/operator-demo/employee.geologist/agent", "agent"), {
		code: "credential_unavailable",
	});
	assert.equal(fake.state.calls, 0);
	assert.deepEqual(
		events.map((event) => event.outcome),
		["denied", "denied", "unavailable"],
	);
	const key = await privateFile(t, "file-key-fixture-value\n");
	const broken = createCredentialResolver(
		{ file: fileAdapter() },
		{
			audit: () => {
				throw new Error("audit disk full");
			},
		},
	);
	await assert.rejects(broken.resolve(owner, `file:${key}`, "agent"), { code: "credential_unavailable" });
});

test("file references keep working and reject loose permissions or unusable values", async (t) => {
	const resolver = createCredentialResolver({ file: fileAdapter() });
	const key = await privateFile(t, "file-key-fixture-value\n");
	assert.equal(await resolver.resolve(owner, `file:${key}`, "agent"), "file-key-fixture-value");
	const loose = await privateFile(t, "file-key-fixture-value\n", 0o644);
	await assert.rejects(resolver.resolve(owner, `file:${loose}`, "agent"), { code: "credential_unavailable" });
	const spaced = await privateFile(t, "has a space inside\n");
	await assert.rejects(resolver.resolve(owner, `file:${spaced}`, "agent"), { code: "credential_unavailable" });
});

test("only a data source may use a several-line value, and only a private key", async (t) => {
	const resolver = createCredentialResolver({ file: fileAdapter() });
	const pem = (label: string, body: string) => `-----BEGIN ${label}-----\n${body}\n-----END ${label}-----`;
	const resolve = async (value: string, purpose: string) =>
		resolver.resolve(owner, `file:${await privateFile(t, `${value}\n`)}`, purpose);
	for (const label of ["PRIVATE KEY", "OPENSSH PRIVATE KEY"]) {
		const key = pem(label, "Zml4dHVyZQ==\nZml4dHVyZQ==");
		assert.equal(await resolve(key, "source"), key);
		for (const purpose of ["agent", "synthesis", "tool", "mcp"])
			await assert.rejects(resolve(key, purpose), { code: "credential_unavailable" });
	}
	const unusable = [
		pem("CERTIFICATE", "Zml4dHVyZQ=="),
		pem("PRIVATE KEY", "header: injected"),
		pem("PRIVATE KEY", ""),
		`${pem("PRIVATE KEY", "Zml4dHVyZQ==")}\nextra-line`,
		"two-lines\nof-text",
	];
	for (const value of unusable) await assert.rejects(resolve(value, "source"), { code: "credential_unavailable" });
});

test("the OS keychain is read through the platform command", async () => {
	const calls: string[][] = [];
	const run = async (command: string[]) => {
		calls.push(command);
		return "keychain-secret-fixture\n";
	};
	for (const [platform, program] of [
		["darwin", "security"],
		["linux", "secret-tool"],
	] as const) {
		const resolver = createCredentialResolver({ keychain: keychainAdapter({ platform, run }) });
		assert.equal(
			await resolver.resolve(owner, "secret:keychain/operator-demo/employee.geologist/agent", "agent"),
			"keychain-secret-fixture",
		);
		assert.equal(calls.at(-1)?.[0], program);
		assert.ok(calls.at(-1)?.includes("operator-demo/employee.geologist/agent"));
	}
	await assert.rejects(
		createCredentialResolver({ keychain: keychainAdapter({ platform: "win32", run }) }).resolve(
			owner,
			"secret:keychain/operator-demo/employee.geologist/agent",
			"agent",
		),
		{ code: "credential_unavailable" },
	);
});

test("keyless Google identity uses short-lived metadata-server tokens and no stored key", async () => {
	let now = 1_000_000_000;
	let minted = 0;
	const metadata = (async (url: string | URL | Request, init?: RequestInit) => {
		assert.match(String(url), /computeMetadata\/v1\/instance\/service-accounts\/default\/token$/);
		assert.equal((init?.headers as Record<string, string> | undefined)?.["Metadata-Flavor"], "Google");
		minted++;
		return Response.json({ access_token: `short-lived-token-${minted}`, expires_in: 300, token_type: "Bearer" });
	}) as typeof globalThis.fetch;
	const events: CredentialAuditEvent[] = [];
	const resolver = createCredentialResolver(
		{ gcp: gcpIdentityAdapter({ fetch: metadata, clock: () => now }) },
		{ ttlMs: 600_000, clock: () => now, audit: (event) => void events.push(event) },
	);
	const reference = "identity:gcp/operator-demo/employee.geologist";
	assert.equal(await resolver.resolve(owner, reference, "agent"), "short-lived-token-1");
	now += 200_000;
	assert.equal(await resolver.resolve(owner, reference, "agent"), "short-lived-token-1");
	now += 80_000;
	assert.equal(await resolver.resolve(owner, reference, "agent"), "short-lived-token-2");
	assert.equal(events[0].expiresInSeconds, 300);
});

test("connectors resolve source credentials as their own employee", async (t) => {
	const key = await privateFile(t, "source-credential-fixture\n");
	const resolve = connectorCredentialResolver(createCredentialResolver({ file: fileAdapter() }));
	assert.equal(
		await resolve(`file:${key}`, { ...owner, assetId: "well-1", taskId: "task-1" }),
		"source-credential-fixture",
	);
	await assert.rejects(
		resolve("secret:vault/other-customer/employee.geologist/source", { ...owner, assetId: "well-1", taskId: "task-1" }),
		{ code: "credential_denied" },
	);
});

test("model profiles accept keyless identity references and never environment fallbacks", () => {
	const profile = (credentialRef: string) => ({
		version: "0.1.0",
		id: "geowiz-synthesis",
		revision: "r1",
		purpose: "synthesis",
		owner,
		provider: "gemini",
		model: "gemini-fixture-001",
		modelRevision: "fixture-001",
		endpoint: "https://generativelanguage.googleapis.com",
		credentialRef,
		capabilities: { toolUse: false, structuredOutput: true },
		limits: { timeoutMs: 1000, maxAttempts: 1, maxOutputTokens: 100, maxRequests: 1, maxInputChars: 1000 },
	});
	assert.equal(
		parseModelProfile(profile("identity:gcp/operator-demo/employee.geologist")).credentialRef,
		"identity:gcp/operator-demo/employee.geologist",
	);
	assert.throws(() => parseModelProfile(profile("env:GEMINI_API_KEY")));
});

test("a private operator configuration builds the configured adapters and a fingerprint-only audit file", async (t) => {
	const { credentialResolverFromConfig, modelCredentialResolver } = await import("../src/credentials.js");
	const token = await privateFile(t, "vault-token-fixture\n");
	const directory = path.dirname(token);
	const write = async (name: string, value: unknown, mode = 0o600) => {
		const file = path.join(directory, name);
		await fs.writeFile(file, JSON.stringify(value), { mode });
		await fs.chmod(file, mode);
		return file;
	};
	const audit = path.join(directory, "credential-audit.jsonl");
	const config = await write("credentials.json", {
		version: "0.1.0",
		ttlSeconds: 30,
		maxAgeDays: 60,
		vault: { address: "https://vault.example:8200", mount: "kv", tokenRef: `file:${token}` },
		keychain: { enabled: true },
		gcp: { enabled: true },
		auditFile: audit,
	});
	const resolver = await credentialResolverFromConfig(config);
	assert.deepEqual([...resolver.backends].sort(), ["file", "gcp", "keychain", "vault"]);
	for (const [name, bad] of [
		["plain-http.json", { version: "0.1.0", vault: { address: "http://vault.example", tokenRef: `file:${token}` } }],
		["unknown.json", { version: "0.1.0", unknown: true }],
		["ttl.json", { version: "0.1.0", ttlSeconds: 0 }],
	] as const)
		await assert.rejects(credentialResolverFromConfig(await write(name, bad)), { code: "invalid_configuration" });
	await assert.rejects(
		credentialResolverFromConfig(await write("exposed.json", { version: "0.1.0" }, 0o644)),
		CredentialError,
	);

	const key = await privateFile(t, "file-key-fixture-value\n");
	const model = modelCredentialResolver(
		owner,
		await credentialResolverFromConfig(await write("audited.json", { version: "0.1.0", auditFile: audit })),
	);
	assert.equal(await model(owner, `file:${key}`, "synthesis"), "file-key-fixture-value");
	await assert.rejects(
		model({ ...owner, employeeId: "employee.economist" }, `file:${key}`, "synthesis"),
		CredentialError,
	);
	const line = await fs.readFile(audit, "utf8");
	assert.ok(!line.includes("file-key-fixture-value") && !line.includes(key));
	assert.equal(JSON.parse(line).outcome, "resolved");
	assert.equal((await fs.stat(audit)).mode & 0o077, 0);
});

test("a failed audit never leaves an unaudited value in the cache", async (t) => {
	const key = await privateFile(t, "file-key-fixture-value\n");
	const resolver = createCredentialResolver(
		{ file: fileAdapter() },
		{ audit: () => Promise.reject(new Error("audit disk full")) },
	);
	for (let attempt = 0; attempt < 2; attempt++)
		await assert.rejects(resolver.resolve(owner, `file:${key}`, "agent"), { code: "credential_unavailable" });
});

test("a plain-HTTP remote Vault address is an invalid configuration", () => {
	assert.throws(() => vaultAdapter({ address: "http://vault.example", tokenRef: "file:/token" }), {
		code: "invalid_configuration",
	});
});

test("trailing slashes in the Vault address do not change the request path", async (t) => {
	const token = await privateFile(t, "vault-token-fixture\n");
	const urls: string[] = [];
	const fake = vaultFake();
	const adapter = vaultAdapter({
		address: "http://127.0.0.1:8200///",
		tokenRef: `file:${token}`,
		fetch: (url, init) => {
			urls.push(String(url));
			return fake.fetch(url, init);
		},
	});
	const reference = "secret:vault/operator-demo/employee.geologist/synthesis";
	assert.equal(await createCredentialResolver({ vault: adapter }).resolve(owner, reference, "synthesis"), V1);
	assert.deepEqual(urls, ["http://127.0.0.1:8200/v1/secret/data/operator-demo/employee.geologist/synthesis"]);
});
