import assert from "node:assert/strict";
import type { IncomingMessage } from "node:http";
import { type TestContext, test } from "node:test";
import { checkTransport } from "../src/conformance.js";
import { type PluginSettings, SourceAccessError, s3Transport } from "../src/index.js";
import { signGet } from "../src/s3-signature.js";
import { objectUrl } from "../src/transport-s3.js";
import { authority, httpsServer, las, sourceAt } from "./support/servers.js";

/** The worked examples that AWS publishes for Signature Version 4 with Amazon S3. */
const example = {
	region: "us-east-1",
	accessKeyId: "AKIAIOSFODNN7EXAMPLE",
	secret: ["wJalrXUtnFEMI", "K7MDENG", "bPxRfiCYEXAMPLEKEY"].join("/"),
	now: new Date("2013-05-24T00:00:00Z"),
};

test("signatures match the examples that AWS publishes", () => {
	const signature = (url: string, headers: Record<string, string> = {}) =>
		signGet({ ...example, url: new URL(url), headers }).authorization.split("Signature=")[1];
	assert.equal(
		signature("https://examplebucket.s3.amazonaws.com/test.txt", { range: "bytes=0-9" }),
		"f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
	);
	assert.equal(
		signature("https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J"),
		"34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7",
	);
});

const keys = { region: "us-test-1", accessKeyId: "FIXTUREKEY", secret: "fixture-object-key" };
const credential = { kind: "secret", value: keys.secret } as const;
const context = () => ({ maxBytes: las.byteLength, credential, signal: AbortSignal.timeout(10_000) });

/** An S3-compatible store that accepts only correctly signed, current requests. */
async function objectStore(t: TestContext) {
	const ca = await authority(t);
	const accepted = (request: IncomingMessage): boolean => {
		const [, year, month, day, hour, minute, second] =
			/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(String(request.headers["x-amz-date"])) ?? [];
		const now = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`);
		const url = new URL(`https://${request.headers.host}${request.url}`);
		return (
			Math.abs(Date.now() - now.getTime()) < 900_000 &&
			request.headers.authorization === signGet({ ...keys, url, now, headers: {} }).authorization
		);
	};
	const objects = new Set(["/logs/wells/well%201%20%28final%29.las"]);
	const server = await httpsServer(t, await ca.issue("store", "DNS:localhost"), (request, response) => {
		if (!accepted(request)) response.writeHead(403).end("<Error><Code>SignatureDoesNotMatch</Code></Error>");
		else if (!objects.has(request.url ?? "")) response.writeHead(404).end();
		else response.writeHead(200, { etag: '"abc123"', "x-amz-version-id": "version-9" }).end(las);
	});
	const settings = {
		allowedLocations: ["s3://logs/wells/"],
		endpoint: server.origin,
		region: keys.region,
		accessKeyId: keys.accessKeyId,
		network: "loopback",
		caFile: ca.caFile,
	};
	return { server, settings };
}

test("the object-storage transport passes conformance", async (t) => {
	const { server, settings } = await objectStore(t);
	await checkTransport(s3Transport, {
		settings,
		source: sourceAt("s3://logs/wells/well%201%20(final).las", las),
		expected: las,
		credential,
		refused: { kind: "secret", value: "old-object-key" },
		denied: [
			"s3://logs/wells/missing.las",
			"s3://logs/private/well.las",
			"s3://logs/wells/../private/well.las",
			"s3://other-bucket/wells/well.las",
			"s3://logs/wells/",
			"s3://logs/wells/well.las?acl",
			"s3://logs/wells/%zz.las",
			`${server.origin}/logs/wells/missing.las`,
		],
	});
	assert.ok(server.requests.every(({ url }) => url?.startsWith("/logs/wells/") && !url.includes("?")));
	assert.ok(!JSON.stringify(server.requests.map(({ headers }) => headers)).includes(keys.secret));
});

test("a bucket outside the allowlist is refused before connecting", async (t) => {
	const { server, settings } = await objectStore(t);
	const opened = s3Transport.open(settings);
	await assert.rejects(opened.fetch(sourceAt("s3://other-bucket/wells/well.las", las), context()), {
		code: "access_denied",
	});
	assert.equal(server.connections(), 0);
});

test("a store can report object versions", async (t) => {
	const { settings } = await objectStore(t);
	const opened = s3Transport.open({ ...settings, revision: "source-reported" });
	const result = await opened.fetch(sourceAt("s3://logs/wells/well%201%20(final).las", las), context());
	assert.deepEqual([result.revision, result.revisionOrigin], ["version-9", "source-reported"]);
});

test("a bucket is addressed by path or by host name", () => {
	const endpoint = new URL("https://s3.example:9000/");
	const address = (addressing: "path" | "virtual-host") => objectUrl(endpoint, addressing, "logs", "/a b/c+d.las").href;
	assert.equal(address("path"), "https://s3.example:9000/logs/a%20b/c%2Bd.las");
	assert.equal(address("virtual-host"), "https://logs.s3.example:9000/a%20b/c%2Bd.las");
});

test("reading without a key is refused before connecting", async (t) => {
	const { server, settings } = await objectStore(t);
	const { credential: _none, ...anonymous } = context();
	const opened = s3Transport.open(settings);
	await assert.rejects(opened.fetch(sourceAt("s3://logs/wells/missing.las", las), anonymous), {
		code: "access_denied",
	});
	assert.equal(server.connections(), 0);
});

test("missing, unknown or unsafe settings stop startup", () => {
	const valid = {
		allowedLocations: ["s3://logs/wells/"],
		endpoint: "https://s3.example",
		region: "us-east-1",
		accessKeyId: "FIXTUREKEY",
	};
	assert.ok(s3Transport.open(valid));
	const unsafe: PluginSettings[] = [
		{ endpoint: undefined },
		{ endpoint: "http://s3.example" },
		{ endpoint: "https://s3.example/path/" },
		{ allowedLocations: ["s3://logs"] },
		{ allowedLocations: ["s3://Logs/"] },
		{ allowedLocations: ["s3://logs:9000/"] },
		{ allowedLocations: ["https://logs/"] },
		{ region: "us east" },
		{ accessKeyId: "" },
		{ addressing: "auto" },
		{ secretAccessKey: "must-not-be-here" },
	];
	for (const changes of unsafe)
		assert.throws(() => s3Transport.open({ ...valid, ...changes }), SourceAccessError, JSON.stringify(changes));
});
