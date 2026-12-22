import assert from "node:assert/strict";
import type { ServerResponse } from "node:http";
import net, { type AddressInfo } from "node:net";
import { type TestContext, test } from "node:test";
import { checkTransport } from "../src/conformance.js";
import { httpsTransport, type PluginSettings, SourceAccessError, type SourceCredential } from "../src/index.js";
import { authority, type FakeHttps, httpsServer, las, sourceAt } from "./support/servers.js";

const key = (value: string): SourceCredential => ({ kind: "secret", value });
const good = key("fixture-token");
const unavailable = { code: "source_unavailable" };
const denied = { code: "access_denied" };
const soon = () => AbortSignal.timeout(10_000);

/** One HTTPS server whose certificate comes from a private authority. */
async function dataRoom(t: TestContext, respond: (response: ServerResponse, server: FakeHttps) => void) {
	const ca = await authority(t);
	const certificate = await ca.issue("server", "DNS:localhost,IP:127.0.0.1");
	const server: FakeHttps = await httpsServer(t, certificate, (_request, response) => respond(response, server));
	const settings = {
		allowedLocations: [`${server.origin}/room/`],
		network: "loopback",
		caFile: ca.caFile,
		requestsPerSecond: 50,
	};
	const read = (
		changes: PluginSettings = {},
		{ locator = `${server.origin}/room/well.las`, maxBytes = las.byteLength, signal = soon(), credential = good } = {},
	) => httpsTransport.open({ ...settings, ...changes }).fetch(sourceAt(locator, las), { maxBytes, credential, signal });
	return { ca, certificate, server, settings, read };
}

test("the HTTPS transport passes conformance", async (t) => {
	const { server, settings } = await dataRoom(t, (response, { requests }) => {
		const { headers, url } = requests[requests.length - 1];
		const status = headers.authorization !== "Bearer fixture-token" ? 401 : url === "/room/well.las" ? 200 : 404;
		response.writeHead(status).end(status === 200 ? las : "error page");
	});
	await checkTransport(httpsTransport, {
		settings,
		source: sourceAt(`${server.origin}/room/well.las`, las),
		expected: las,
		credential: good,
		refused: key("expired-token"),
		denied: [
			`${server.origin}/room/missing.las`,
			`${server.origin}/room/../private.las`,
			`${server.origin}/room/%2e%2e/private.las`,
			`${server.origin}/room/..%2fprivate.las`,
			`${server.origin}/other/well.las`,
			`http://localhost:${server.port}/room/well.las`,
			`https://user:password@localhost:${server.port}/room/well.las`,
			"room/well.las",
		],
	});
	assert.ok(
		server.requests.every(({ url }) => url === "/room/well.las" || url === "/room/missing.las"),
		"only permitted locations may be requested",
	);
});

test("a location outside the allowlist is refused before connecting", async (t) => {
	const { read, server } = await dataRoom(t, (response) => response.end(las));
	for (const locator of [`https://127.0.0.1:${server.port}/room/well.las`, `${server.origin}/room2/well.las`])
		await assert.rejects(read({}, { locator }), denied);
	assert.equal(server.connections(), 0);
});

test("an address outside the declared network is refused before connecting", async (t) => {
	const { read, server } = await dataRoom(t, (response) => response.end(las));
	const byAddress = `https://127.0.0.1:${server.port}/room/`;
	for (const network of ["public", "private"]) {
		await assert.rejects(read({ network }), denied, "a name that resolves to another network");
		await assert.rejects(
			read({ network, allowedLocations: [byAddress] }, { locator: `${byAddress}well.las` }),
			denied,
			"an address literal",
		);
	}
	const metadata = "https://169.254.169.254/latest/";
	for (const network of ["public", "private", "loopback"])
		await assert.rejects(read({ network, allowedLocations: [metadata] }, { locator: `${metadata}token` }), denied);
	assert.equal(server.connections(), 0);
	await read({ allowedLocations: [byAddress] }, { locator: `${byAddress}well.las` });
	assert.equal(server.connections(), 1);
});

test("a redirect is never followed", async (t) => {
	const target = await dataRoom(t, (response) => response.end(las));
	const { read, server } = await dataRoom(t, (response) =>
		response.writeHead(302, { location: `${target.server.origin}/room/well.las` }).end(),
	);
	await assert.rejects(read(), unavailable);
	assert.equal(server.connections(), 1);
	assert.equal(target.server.connections(), 0);
});

test("a certificate that is untrusted or for another host is refused", async (t) => {
	const { ca, read, server } = await dataRoom(t, (response) => response.end(las));
	const { caFile: _ca, ...publicTrust } = { caFile: undefined };
	await assert.rejects(read({ ...publicTrust, caFile: (await authority(t)).caFile }), unavailable);
	const wrong = await httpsServer(t, await ca.issue("other", "DNS:other.example"), (_request, response) =>
		response.end(las),
	);
	const allowedLocations = [`${wrong.origin}/room/`];
	await assert.rejects(read({ allowedLocations }, { locator: `${wrong.origin}/room/well.las` }), unavailable);
	assert.equal(server.requests.length + wrong.requests.length, 0, "no credential is sent without trusted TLS");
});

test("a server that does not speak TLS is refused", async (t) => {
	const { read } = await dataRoom(t, (response) => response.end(las));
	const received: Buffer[] = [];
	const plain = net.createServer((socket) => {
		socket.on("error", () => {});
		socket.on("data", (data) => {
			received.push(data);
			socket.end("HTTP/1.1 200 OK\r\n\r\n");
		});
	});
	await new Promise<void>((resolve) => plain.listen(0, "127.0.0.1", resolve));
	t.after(() => plain.close());
	const base = `https://localhost:${(plain.address() as AddressInfo).port}/room/`;
	await assert.rejects(read({ allowedLocations: [base] }, { locator: `${base}well.las` }), unavailable);
	assert.ok(!Buffer.concat(received).includes("fixture-token"));
});

test("an oversized, truncated or compressed answer is refused", async (t) => {
	let respond: (response: ServerResponse) => void = () => {};
	const { read } = await dataRoom(t, (response) => respond(response));
	const large = Buffer.alloc(las.byteLength + 1, "x");
	const answers: ((response: ServerResponse) => void)[] = [
		(response) => response.writeHead(200, { "content-length": large.byteLength }).end(large),
		(response) => {
			// Without a declared length, the limit must hold while bytes arrive.
			response.write(large.subarray(0, 10));
			response.end(large.subarray(10));
		},
		(response) => {
			response.writeHead(200, { "content-length": las.byteLength });
			response.write(las.subarray(0, 10), () => response.destroy());
		},
		(response) => response.writeHead(200, { "content-encoding": "gzip" }).end(las),
		(response) => response.writeHead(206).end(las),
	];
	for (const answer of answers) {
		respond = answer;
		await assert.rejects(read(), unavailable);
	}
});

test("a slow server is abandoned at the deadline", async (t) => {
	const { read, server } = await dataRoom(t, (response) => void response.write("~V"));
	const started = performance.now();
	await assert.rejects(read({}, { signal: AbortSignal.timeout(200) }), unavailable);
	assert.ok(performance.now() - started < 5_000);
	assert.equal(server.requests.length, 1);
});

test("a busy server is asked again a limited number of times, with growing waits", async (t) => {
	let busy = 1;
	let headers: Record<string, string> = {};
	const { read, server } = await dataRoom(t, (response, { requests }) =>
		requests.length <= busy ? response.writeHead(503, headers).end() : response.end(las),
	);
	const started = performance.now();
	assert.deepEqual(Buffer.from((await read()).bytes), las);
	assert.ok(performance.now() - started >= 200, "it must wait before asking again");
	assert.equal(server.requests.length, 2);

	busy = Number.POSITIVE_INFINITY;
	server.requests.length = 0;
	await assert.rejects(read(), unavailable);
	assert.equal(server.requests.length, 3);

	server.requests.length = 0;
	headers = { "retry-after": "3600" };
	await assert.rejects(read(), unavailable);
	assert.equal(server.requests.length, 1, "a long requested wait is an answer, not a reason to hold the task");
});

test("requests are spaced to respect the configured rate", async (t) => {
	const { server, settings } = await dataRoom(t, (response) => response.end(las));
	const opened = httpsTransport.open({ ...settings, requestsPerSecond: 10 });
	const source = sourceAt(`${server.origin}/room/well.las`, las);
	const started = performance.now();
	const context = { maxBytes: las.byteLength, credential: good, signal: soon() };
	await Promise.all([1, 2, 3].map(() => opened.fetch(source, context)));
	assert.ok(performance.now() - started >= 190);
});

test("an API key header or a client certificate can carry the sign-in", async (t) => {
	const { ca, certificate, read, server } = await dataRoom(t, (response) => response.end(las));
	await read({ apiKeyHeader: "X-Api-Key" });
	assert.equal(server.requests[0].headers["x-api-key"], "fixture-token");
	assert.equal(server.requests[0].headers.authorization, undefined);

	const mutual = await httpsServer(
		t,
		{ ...certificate, ca: ca.caFile && (await import("node:fs")).readFileSync(ca.caFile), requestCert: true },
		(_request, response) => response.end(las),
	);
	const client = await ca.issue("client", "DNS:employee.fixture");
	const credential = { kind: "client-certificate", certificate: client.cert, key: client.key } as const;
	const target = { allowedLocations: [`${mutual.origin}/room/`] };
	const locator = `${mutual.origin}/room/well.las`;
	await read(target, { locator, credential });
	await assert.rejects(read(target, { locator }), unavailable);
	assert.equal(mutual.requests.length, 1);
});

test("a revision reported by the server is returned only when the operator asks for it", async (t) => {
	let headers: Record<string, string> = { etag: 'W/"v7"' };
	const { read } = await dataRoom(t, (response) => response.writeHead(200, headers).end(las));
	const declared = await read();
	assert.deepEqual([declared.revision, declared.revisionOrigin], ["r1", "operator-declared"]);
	const reported = await read({ revision: "source-reported" });
	assert.deepEqual([reported.revision, reported.revisionOrigin], ["v7", "source-reported"]);
	assert.equal(reported.asOf, "2026-10-07T12:00:00Z", "a server date never replaces the operator's as-of date");
	headers = {};
	await assert.rejects(read({ revision: "source-reported" }), { code: "revision_mismatch" });
});

test("a forbidden source is a denial, not an outage", async (t) => {
	const { read, server } = await dataRoom(t, (response) => response.writeHead(403).end());
	await assert.rejects(read(), denied);
	assert.equal(server.requests.length, 1);
});

test("missing, unknown or unsafe settings stop startup", () => {
	const allowedLocations = ["https://data.example/room/"];
	assert.ok(httpsTransport.open({ allowedLocations }));
	const unsafe: PluginSettings[] = [
		{},
		{ allowedLocations: [] },
		{ allowedLocations: "https://data.example/room/" },
		{ allowedLocations: ["http://data.example/room/"] },
		{ allowedLocations: ["https://data.example/room"] },
		{ allowedLocations: ["https://data.example/room/?all=1"] },
		{ allowedLocations: ["https://*.example/"] },
		{ allowedLocations: ["https://data.example:443/room/"] },
		{ allowedLocations, network: "any" },
		{ allowedLocations, caFile: "relative.pem" },
		{ allowedLocations, caFile: "/missing/ca.pem" },
		{ allowedLocations, requestsPerSecond: 0 },
		{ allowedLocations, apiKeyHeader: "bad header" },
		{ allowedLocations, revision: "latest" },
		{ allowedLocations, constructor: "x" },
	];
	for (const settings of unsafe)
		assert.throws(() => httpsTransport.open(settings), SourceAccessError, JSON.stringify(settings));
});
