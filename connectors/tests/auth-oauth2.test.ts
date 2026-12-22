import assert from "node:assert/strict";
import fs from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { type TestContext, test } from "node:test";
import type { PluggableConnectorConfiguration } from "@shaleyeah/contracts";
import { checkAuthProvider } from "../src/conformance.js";
import {
	createConnectorRuntime,
	httpsTransport,
	oauth2ClientCredentials,
	type PluginSettings,
	SourceAccessError,
	type SourceAuditEvent,
	standardFormats,
} from "../src/index.js";
import { authority, digest, httpsServer, las, sourceAt } from "./support/servers.js";

const secret = "client secret/with+symbols";
const unavailable = { code: "source_unavailable" };

async function body(request: IncomingMessage): Promise<URLSearchParams> {
	const chunks: Buffer[] = [];
	for await (const chunk of request) chunks.push(chunk);
	return new URLSearchParams(Buffer.concat(chunks).toString());
}

type Respond = (response: ServerResponse, request: IncomingMessage, form: URLSearchParams) => void;
async function tokenServer(t: TestContext, respond: Respond) {
	const ca = await authority(t);
	const certificate = await ca.issue("server", "DNS:localhost");
	const server = await httpsServer(t, certificate, async (request, response) =>
		respond(response, request, await body(request)),
	);
	const settings = {
		tokenUrl: `${server.origin}/oauth/token`,
		clientId: "geologist:reader",
		network: "loopback",
		caFile: ca.caFile,
	};
	const authorize = (changes: PluginSettings = {}, signal = AbortSignal.timeout(10_000)) =>
		oauth2ClientCredentials.authorize({
			settings: { ...settings, ...changes },
			resolve: async () => secret,
			scope: { customerId: "fixture", assetId: "fixture", taskId: "fixture", employeeId: "fixture" },
			sourceId: "evidence.network",
			signal,
		});
	return { ca, certificate, server, settings, authorize };
}
const token = (value: object) => (response: ServerResponse) =>
	void response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(value));
const issued = { access_token: "issued-token", token_type: "Bearer", expires_in: 600 };

test("the OAuth2 sign-in passes conformance", async (t) => {
	const { settings } = await tokenServer(t, token(issued));
	await checkAuthProvider(oauth2ClientCredentials, {
		settings,
		credentialRef: "secret:vault/fixture/geologist/data-room",
		resolved: secret,
	});
});

test("the client secret travels only as the standard describes, and the expiry is kept", async (t) => {
	const forms: URLSearchParams[] = [];
	const { authorize, server } = await tokenServer(t, (response, _request, form) => {
		forms.push(form);
		token(issued)(response);
	});
	const before = Date.now();
	const result = await authorize({ scope: "logs.read wells.read", audience: "https://data.example/" });
	assert.deepEqual(result.credential, { kind: "secret", value: "issued-token" });
	assert.ok(result.expiresAt && result.expiresAt >= before + 600_000 && result.expiresAt <= Date.now() + 600_000);
	assert.equal(server.requests[0].method, "POST");
	// RFC 6749 section 2.3.1: form-encode each part, then join and base64-encode them.
	const encoded = Buffer.from("geologist%3Areader:client+secret%2Fwith%2Bsymbols").toString("base64");
	assert.equal(server.requests[0].headers.authorization, `Basic ${encoded}`);
	assert.deepEqual(Object.fromEntries(forms[0]), {
		grant_type: "client_credentials",
		scope: "logs.read wells.read",
		audience: "https://data.example/",
	});

	await authorize({ clientAuthentication: "body" });
	assert.equal(server.requests[1].headers.authorization, undefined);
	assert.deepEqual(Object.fromEntries(forms[1]), {
		grant_type: "client_credentials",
		client_id: "geologist:reader",
		client_secret: secret,
	});
});

test("a refused or malformed token answer fails without disclosure", async (t) => {
	let respond: Respond = () => {};
	const { authorize } = await tokenServer(t, (...args) => respond(...args));
	const answers: Respond[] = [
		(response) => response.writeHead(401).end(JSON.stringify({ error: "invalid_client", hint: secret })),
		(response) => response.writeHead(302, { location: "https://other.example/token" }).end(),
		(response) => response.end("not json"),
		(response) => response.end("null"),
		(response) => response.end(JSON.stringify({ ...issued, access_token: "x".repeat(70_000) })),
		token({ ...issued, access_token: "" }),
		token({ ...issued, access_token: "line\r\nbreak" }),
		token({ ...issued, token_type: "mac" }),
		token({ ...issued, expires_in: "soon" }),
		token({ ...issued, expires_in: -1 }),
		token({ token_type: "Bearer" }),
	];
	for (const answer of answers) {
		respond = answer;
		await assert.rejects(authorize(), (error: Error) => {
			assert.ok(error instanceof SourceAccessError && error.code === "source_unavailable");
			assert.ok(!`${error.stack}${JSON.stringify(error)}`.includes(secret));
			return true;
		});
	}
	const { expires_in: _none, ...unlimited } = issued;
	respond = token(unlimited);
	assert.equal((await authorize()).expiresAt, undefined, "without an expiry, every read signs in again");
});

test("unsafe token settings are refused before the secret is used", async (t) => {
	const { authorize, server } = await tokenServer(t, token(issued));
	const unsafe: PluginSettings[] = [
		{ tokenUrl: server.origin.replace("https", "http") },
		{ tokenUrl: undefined },
		{ clientId: "" },
		{ network: "public" },
		{ clientAuthentication: "none" },
	];
	for (const changes of unsafe) await assert.rejects(authorize(changes), { code: "access_denied" });
	assert.equal(server.connections(), 0);
});

/** The whole path: sign in, fetch over HTTPS, verify, publish. */
async function connector(t: TestContext, respondToken: Respond, accepted: () => string) {
	const { ca, certificate, server: login, settings } = await tokenServer(t, respondToken);
	const seen: (string | undefined)[] = [];
	const data = await httpsServer(t, certificate, (request, response) => {
		seen.push(request.headers.authorization);
		response.writeHead(request.headers.authorization === `Bearer ${accepted()}` ? 200 : 401).end(las);
	});
	const file = new URL("../../contracts/fixtures/data-connectors-0.2.0.json", import.meta.url);
	const config = JSON.parse(await fs.readFile(file, "utf8")).configuration as PluggableConnectorConfiguration;
	const asOf = new Date(Date.now() - 60_000).toISOString();
	const source = sourceAt(`${data.origin}/room/well.las`, las);
	config.manifest.sourceKinds = ["licensed-export"];
	config.manifest.formats = ["las"];
	config.manifest.limits.timeoutMs = 20_000;
	config.grant.sourceIds = [source.evidence.id];
	config.grant.expiresAt = new Date(Date.now() + 3_600_000).toISOString();
	config.sources = [{ ...source, evidence: { ...source.evidence, asOf, usagePolicy: config.grant.usagePolicy } }];
	config.transport = {
		ref: { id: httpsTransport.id, version: httpsTransport.version },
		settings: { allowedLocations: [`${data.origin}/room/`], network: "loopback", caFile: ca.caFile },
	};
	const { id, version } = oauth2ClientCredentials;
	config.auth = { ref: { id, version }, credentialRef: "secret:vault/fixture/geologist/data-room", settings };
	const events: SourceAuditEvent[] = [];
	const runtime = createConnectorRuntime(config, {
		transports: [httpsTransport],
		authProviders: [oauth2ClientCredentials],
		formats: standardFormats,
		currentGrant: async () => config.grant,
		audit: async (event) => void events.push(event),
		resolveCredential: async () => secret,
	});
	const principal = {
		subjectId: config.grant.subjectId,
		customerId: config.scope.customerId,
		employeeId: config.scope.employeeId,
		scopes: ["source:read"],
	};
	return { fetch: () => runtime.fetch(runtime.request(source.evidence.id), principal), events, login, seen };
}

test("a source is read with a token that is reused, and replaced once when the source withdraws it", async (t) => {
	let count = 0;
	let accepted = "token-1";
	const run = await connector(
		t,
		(response) => token({ ...issued, access_token: `token-${++count}` })(response),
		() => accepted,
	);
	const { artifact } = await run.fetch();
	assert.equal(artifact.evidence.hash.value, digest(las));
	assert.deepEqual(artifact.adapterRef, { id: "https", version: "0.1.0" });
	await run.fetch();
	assert.equal(run.login.requests.length, 1);
	accepted = "token-2";
	await run.fetch();
	assert.deepEqual(run.seen, ["Bearer token-1", "Bearer token-1", "Bearer token-1", "Bearer token-2"]);
	assert.ok(!JSON.stringify([artifact, run.events]).includes("token-"));
});

test("a 401 from the token endpoint after one refresh publishes nothing and discloses nothing", async (t) => {
	let count = 0;
	const run = await connector(
		t,
		(response) => (++count === 1 ? token(issued)(response) : void response.writeHead(401).end(secret)),
		() => "withdrawn",
	);
	await assert.rejects(run.fetch(), (error: SourceAccessError) => {
		assert.equal(error.code, unavailable.code);
		assert.ok(![secret, "issued-token"].some((value) => `${error.stack}${JSON.stringify(error)}`.includes(value)));
		return true;
	});
	assert.equal(run.login.requests.length, 2);
	assert.equal(run.seen.length, 1);
	assert.equal(run.events.at(-1)?.stage, "denied");
	assert.ok(!run.events.some((event) => event.stage === "retrieved"));
	assert.ok(![secret, "issued-token"].some((value) => JSON.stringify(run.events).includes(value)));
});
