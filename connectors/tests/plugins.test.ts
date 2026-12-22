/**
 * Transport, sign-in and format plug-ins (#817). The reusable checks in src/conformance.ts
 * run here against the installed plug-ins; every future adapter runs the same ones.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { PluggableConnectorConfiguration, PluggableSourceGrant } from "@shaleyeah/contracts";
import { checkAuthProvider, checkFormatProfile, checkTransport } from "../src/conformance.js";
import {
	type ConnectorOptions,
	createConnectorRuntime,
	csvFormat,
	jsonFormat,
	lasFormat,
	operatorFileTransport,
	SourceAccessError,
	type SourceAuditEvent,
	SourceAuthenticationError,
	type SourceAuthProvider,
	type SourceTransport,
	standardFormats,
	staticKeyAuth,
} from "../src/index.js";

const fixture = JSON.parse(
	await fs.readFile(new URL("../../contracts/fixtures/data-connectors-0.2.0.json", import.meta.url), "utf8"),
).configuration as PluggableConnectorConfiguration;
const now = new Date("2026-10-07T12:30:00Z");
const document = Buffer.from('{"wells":[{"name":"Fixture 1","depth":0},{"name":"Fixture 2","depth":8410}]}');
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const scope = fixture.scope;
const principal = {
	subjectId: fixture.grant.subjectId,
	customerId: scope.customerId,
	employeeId: scope.employeeId,
	scopes: [...fixture.grant.requiredScopes, ...fixture.manifest.requiredScopes],
};

function configuration(bytes: Uint8Array = document): PluggableConnectorConfiguration {
	const value = structuredClone(fixture);
	value.sources[0].evidence.hash.value = digest(bytes);
	value.sources[0].evidence.asOf = "2026-10-07T12:00:00Z";
	value.grant.expiresAt = "2026-10-08T12:00:00Z";
	return value;
}

type Attempt = (credential: string | undefined) => Uint8Array;
/** A stand-in internal API that records the credential each request carried. */
function api(seen: (string | undefined)[], respond: Attempt = () => document): SourceTransport {
	return {
		id: "fixture.internal-api",
		version: "0.1.0",
		sourceKinds: ["internal-api"],
		open: (settings) => {
			assert.deepEqual(settings, { collection: "wells" });
			return {
				async fetch(source, { credential }) {
					const value = credential?.kind === "secret" ? credential.value : undefined;
					seen.push(value);
					return {
						bytes: respond(value),
						revision: source.evidence.revision,
						asOf: source.evidence.asOf,
						revisionOrigin: "source-reported",
					};
				},
				async list({ cursor, limit }) {
					const start = cursor ? Number(cursor) : 0;
					const names = ["one", "two", "three"].slice(start, start + limit);
					return {
						entries: names.map((locator) => ({ locator, revision: "r1", asOf: null, byteLength: 10 })),
						nextCursor: start + limit < 3 ? String(start + limit) : null,
					};
				},
			};
		},
	};
}

interface Harness extends Partial<ConnectorOptions> {
	config?: PluggableConnectorConfiguration;
	grant?: () => PluggableSourceGrant;
}
function runtime({ config = configuration(), grant, ...options }: Harness) {
	const events: SourceAuditEvent[] = [];
	const connector = createConnectorRuntime(config, {
		transports: [api([])],
		authProviders: [staticKeyAuth],
		formats: standardFormats,
		currentGrant: async () => (grant ? grant() : config.grant),
		audit: async (event) => void events.push(event),
		resolveCredential: async () => "fixture-source-key",
		clock: () => now,
		...options,
	});
	return { connector, events, request: connector.request(config.sources[0].evidence.id) };
}

test("a JSON source is published with its hash, revision, as-of and plug-in versions", async () => {
	const seen: (string | undefined)[] = [];
	const { connector, events, request } = runtime({ transports: [api(seen)] });
	const { artifact, bytes } = await connector.fetch(request, principal);
	assert.deepEqual(Buffer.from(bytes), document);
	assert.equal(artifact.contractVersion, "0.2.0");
	assert.equal(artifact.format, "json");
	assert.equal(artifact.evidence.hash.value, digest(document));
	assert.equal(artifact.evidence.asOf, "2026-10-07T12:00:00Z");
	assert.deepEqual(artifact.adapterRef, { id: "fixture.internal-api", version: "0.1.0" });
	assert.equal(artifact.parserRef.id, "json-shape");
	assert.deepEqual(seen, ["fixture-source-key"]);
	const shown = JSON.stringify([artifact, events]);
	for (const secret of ["fixture-source-key", "secret:vault", "collection"]) assert.ok(!shown.includes(secret), secret);
	await assert.rejects(
		connector.withSnapshot({ artifact, bytes }, principal, async () => true),
		{ code: "invalid_contract" },
		"a copied result was never issued by this runtime",
	);
});

/** A provider whose tokens last ten minutes, as an OAuth2 token endpoint would issue them. */
function tokens(clock: () => Date) {
	const issued: string[] = [];
	const provider: SourceAuthProvider = {
		id: "static-key",
		version: "0.1.0",
		async authorize({ resolve }) {
			assert.equal(await resolve(), "fixture-source-key");
			issued.push(`token-${issued.length + 1}`);
			return {
				credential: { kind: "secret", value: issued[issued.length - 1] },
				expiresAt: clock().getTime() + 600_000,
			};
		},
	};
	return { issued, provider };
}

test("an expired token is refreshed once, before transport, and a valid one is reused", async () => {
	let time = now;
	const seen: (string | undefined)[] = [];
	const { issued, provider } = tokens(() => time);
	const { connector, request } = runtime({
		transports: [api(seen)],
		authProviders: [provider],
		clock: () => time,
	});
	await connector.fetch(request, principal);
	await connector.fetch(request, principal);
	time = new Date(now.getTime() + 11 * 60_000);
	await connector.fetch(request, principal);
	assert.deepEqual(issued, ["token-1", "token-2"]);
	assert.deepEqual(seen, ["token-1", "token-1", "token-2"]);
});

test("a rejected credential is replaced once; a second rejection fails without disclosure", async () => {
	for (const accepted of ["token-2", "none"]) {
		const seen: (string | undefined)[] = [];
		const { issued, provider } = tokens(() => now);
		const { connector, events, request } = runtime({
			authProviders: [provider],
			transports: [
				api(seen, (credential) => {
					if (credential !== accepted) throw new SourceAuthenticationError();
					return document;
				}),
			],
		});
		if (accepted === "token-2") await connector.fetch(request, principal);
		else {
			await assert.rejects(connector.fetch(request, principal), { code: "source_unavailable" });
			assert.equal(events.at(-1)?.stage, "denied");
			assert.ok(!JSON.stringify(events).includes("token-"));
		}
		assert.deepEqual(seen, ["token-1", "token-2"]);
		assert.equal(issued.length, 2);
	}
});

test("cached tokens are never shared between sources", async () => {
	const { issued, provider } = tokens(() => now);
	const config = configuration();
	const second = structuredClone(config.sources[0]);
	second.evidence.id = "source-second";
	config.sources.push(second);
	config.grant.sourceIds.push(second.evidence.id);
	const { connector } = runtime({ config, authProviders: [provider] });
	for (const source of config.sources) await connector.fetch(connector.request(source.evidence.id), principal);
	assert.equal(issued.length, 2);
});

test("a grant revoked before publication publishes nothing, is audited, and removes the snapshot", async () => {
	let revoked = false;
	const config = configuration();
	const { connector, events, request } = runtime({ config, grant: () => ({ ...config.grant, revoked }) });
	const fetched = await connector.fetch(request, principal);
	let snapshot = "";
	await assert.rejects(
		connector.withSnapshot(fetched, principal, async (file) => {
			snapshot = file;
			revoked = true;
			return "must not be published";
		}),
		{ code: "access_denied" },
	);
	await assert.rejects(fs.stat(snapshot));
	assert.equal(events.at(-1)?.stage, "denied");
	const count = events.length;
	await assert.rejects(connector.fetch(request, principal), { code: "access_denied" });
	assert.equal(events.at(-1)?.stage, "denied");
	assert.ok(events.length > count);
});

test("listing is paged, needs its own permission, and is audited without locators", async () => {
	const config = configuration();
	const { connector, events } = runtime({ config });
	const first = await connector.list(principal, { limit: 2 });
	assert.deepEqual(
		first.entries.map((entry) => entry.locator),
		["one", "two"],
	);
	const last = await connector.list(principal, { cursor: first.nextCursor, limit: 2 });
	assert.deepEqual([last.entries.length, last.nextCursor], [1, null]);
	assert.ok(events.every((event) => event.operation === "list" && !JSON.stringify(event).includes("one")));
	await assert.rejects(connector.list({ ...principal, subjectId: "different" }), { code: "access_denied" });
	config.grant.operations = ["fetch"];
	await assert.rejects(runtime({ config }).connector.list(principal), { code: "access_denied" });
	for (const limit of [0, 1001, 1.5])
		await assert.rejects(connector.list(principal, { limit }), { code: "invalid_contract" });
});

test("configuration that names an uninstalled plug-in stops at startup", () => {
	const missing = [{ transports: [] }, { authProviders: [] }, { formats: [lasFormat, csvFormat] }];
	for (const options of missing) assert.throws(() => runtime(options), { code: "unsupported_capability" });
	const anonymous = { ...configuration(), auth: null };
	assert.ok(runtime({ config: anonymous, authProviders: [], resolveCredential: undefined }).connector);
});

const plain = { evidence: fixture.sources[0].evidence, accessNotes: "", licenseNotes: "", jurisdiction: "US-TX" };
const operatorUnits = [{ field: "DEPTH", unit: "FT", origin: "operator-declared" as const }];
const las = "~V\nVERS. 2.0\nWRAP. NO\n~W\nNULL. -999.25\n~C\nDEPT.FT : depth\nGR.GAPI : gamma\n~A\n0 1.5\n1 2.5\n";

for (const { profile, valid, units, invalid } of [
	{
		profile: csvFormat,
		valid: "DEPTH,NOTE\n0,ok\n",
		units: operatorUnits,
		invalid: ["DEPTH,DEPTH\n1,2\n", "DEPTH,NOTE\n", "NOTE\nmissing the declared unit field\n", 'DEPTH,NOTE\n0,"open\n'],
	},
	{
		profile: lasFormat,
		valid: las,
		units: [{ field: "DEPT", unit: "FT", origin: "header" as const }],
		invalid: [las.replace("VERS. 2.0", "VERS. 3.0"), las.replace("0 1.5", "0 text"), las.replace("DEPT.FT", "DEPT.M")],
	},
	{
		profile: jsonFormat,
		valid: document.toString(),
		units: [{ field: "wells.depth", unit: "FT", origin: "operator-declared" as const }],
		invalid: ["not json", '"text only"', "17", '{"wells":[{"name":"no depth"}]}', "[".repeat(200) + "]".repeat(200)],
	},
])
	test(`format profile ${profile.format} passes conformance`, () =>
		checkFormatProfile(profile, {
			source: { ...plain, sourceKind: "operator-file", format: profile.format, locator: "input", units },
			valid: Buffer.from(valid),
			invalid: invalid.map((text) => Buffer.from(text)),
		}));

test("the static key sign-in passes conformance", () =>
	checkAuthProvider(staticKeyAuth, {
		settings: {},
		credentialRef: "secret:vault/a/b/c",
		resolved: "fixture-source-key",
	}));

test("the operator file transport passes conformance, lists its folder and stays inside it", async (t) => {
	const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "connector-files-")));
	t.after(() => fs.rm(root, { recursive: true, force: true }));
	await fs.mkdir(path.join(root, "logs"));
	for (const name of ["a.json", "b.json", "logs/c.json"]) await fs.writeFile(path.join(root, name), document);
	await fs.symlink("/etc/hosts", path.join(root, "link.json"));
	const source = { ...plain, sourceKind: "operator-file", format: "json", locator: "a.json", units: [] } as const;
	await checkTransport(operatorFileTransport, {
		settings: { workspaceRoot: root },
		source: { ...source, units: [] },
		expected: document,
		denied: ["../a.json", "/etc/passwd", "missing.json", "link.json", "logs"],
	});
	const opened = operatorFileTransport.open({ workspaceRoot: root });
	const signal = AbortSignal.timeout(1000);
	const first = await opened.list?.({ limit: 2, cursor: null, signal });
	const second = await opened.list?.({ limit: 2, cursor: first?.nextCursor ?? null, signal });
	assert.deepEqual(
		[...(first?.entries ?? []), ...(second?.entries ?? [])].map((entry) => entry.locator),
		["a.json", "b.json", "logs/c.json"],
	);
	assert.equal(second?.nextCursor, null);
	for (const settings of [{}, { workspaceRoot: "relative" }, { workspaceRoot: root, extra: true }])
		assert.throws(() => operatorFileTransport.open(settings), SourceAccessError);
});
