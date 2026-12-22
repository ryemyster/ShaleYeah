/**
 * A LAS file in an object-storage data room, read through the real MCP tool (#819). The store
 * is a loopback stand-in with a throwaway certificate; the live check in
 * docs/DATA_SOURCES.md covers a real one.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import https from "node:https";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { credentialResolverFromConfig } from "@shaleyeah/sdk";
import { GeowizServer } from "../src/index.js";
import { createFileSourceAudit, loadSourceBinding } from "../src/source-config.js";
import { sourceConfig } from "./fixtures/source-config.mjs";

const sample = fileURLToPath(new URL("sample-files/sample.las", import.meta.url));
const objectKey = "fixture-object-storage-key";
const principal = {
	subjectId: "operator",
	customerId: "operator-demo",
	employeeId: "employee.geologist",
	scopes: ["mcp:connect", "geowiz:quality", "source:read"],
};

async function objectStore(t: TestContext, directory: string) {
	const [key, cert] = [path.join(directory, "store.key"), path.join(directory, "store.pem")];
	const request = ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "2"];
	const subject = ["-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"];
	execFileSync("openssl", [...request, ...subject, "-keyout", key, "-out", cert], { stdio: "pipe" });
	const seen: string[] = [];
	const bytes = await fs.readFile(sample);
	const server = https.createServer({ key: await fs.readFile(key), cert: await fs.readFile(cert) }, (req, res) => {
		seen.push(`${req.url} ${req.headers.authorization}`);
		res.end(bytes);
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	t.after(() => server.close());
	return { cert, endpoint: `https://localhost:${(server.address() as AddressInfo).port}`, seen };
}

test("the Geologist's quality review reads a LAS file from object storage with provenance", async (t) => {
	const directory = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "geowiz-network-source-")));
	t.after(() => fs.rm(directory, { recursive: true, force: true }));
	const inside = (name: string) => path.join(directory, name);
	const store = await objectStore(t, directory);
	const {
		adapterRef: _adapter,
		workspaceRoot: _root,
		credentialRef: _none,
		...shared
	} = await sourceConfig(sample, principal);
	const locator = "s3://data-room/wells/sample.las";
	shared.sources[0].locator = locator;
	const config = {
		...shared,
		contractVersion: "0.2.0",
		manifest: { ...shared.manifest, contractVersion: "0.2.0" },
		transport: {
			ref: { id: "s3", version: "0.1.0" },
			settings: {
				allowedLocations: ["s3://data-room/wells/"],
				endpoint: store.endpoint,
				region: "us-test-1",
				accessKeyId: "FIXTUREKEY",
				network: "loopback",
				caFile: store.cert,
			},
		},
		auth: { ref: { id: "static-key", version: "0.1.0" }, credentialRef: `file:${inside("key")}`, settings: {} },
	};
	await fs.writeFile(inside("key"), `${objectKey}\n`, { mode: 0o600 });
	await fs.writeFile(inside("credentials.json"), JSON.stringify({ version: "0.1.0" }), { mode: 0o600 });
	await fs.writeFile(inside("sources.json"), JSON.stringify(config), { mode: 0o600 });
	const credentials = await credentialResolverFromConfig(inside("credentials.json"));
	const audit = createFileSourceAudit(inside("audit.jsonl"));
	const { runtime } = await loadSourceBinding(inside("sources.json"), audit, credentials);

	const accessToken = randomBytes(32).toString("base64url");
	const policy = {
		id: "fixture",
		version: "r1",
		connectionScopes: ["mcp:connect"],
		toolScopes: { assess_quality: ["geowiz:quality"] },
		resourceScopes: {},
	};
	const access = {
		mode: "local" as const,
		accessToken,
		allowedHosts: ["127.0.0.1"],
		principal,
		policy,
		audit: () => {},
	};
	const port = process.env.PORT;
	process.env.PORT = "0";
	const server = new GeowizServer({ dataPath: directory, sourceRuntime: runtime, http: { access } });
	if (port === undefined) delete process.env.PORT;
	else process.env.PORT = port;
	const client = new Client(
		{ name: "network-source", version: "0.1.0" },
		{ versionNegotiation: { mode: { pin: "2026-07-28" } } },
	);
	t.after(async () => {
		await client.close();
		await server.stop();
	});
	await server.initialize();
	const headers = { Authorization: `Bearer ${accessToken}` };
	const url = new URL(`http://127.0.0.1:${server.httpPort()}/mcp`);
	await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers } }));
	const review = (filePath: string) =>
		client.callTool({ name: "assess_quality", arguments: { filePath, dataType: "las" } });

	const result = await review(shared.sources[0].evidence.id);
	assert.notEqual(result.isError, true, JSON.stringify(result.content));
	const { analysis } = result.structuredContent as {
		analysis: { inputReview: { status: string }; sourceArtifact: Record<string, unknown> };
	};
	const { adapterRef, evidence } = analysis.sourceArtifact as { adapterRef: unknown; evidence: { hash: unknown } };
	assert.deepEqual(adapterRef, { id: "s3", version: "0.1.0" });
	assert.deepEqual(evidence.hash, shared.sources[0].evidence.hash);
	assert.ok(analysis.inputReview);

	assert.equal((await review("s3://data-room/private/other.las")).isError, true);
	assert.equal(store.seen.length, 1, "a location that is not configured is never requested");
	assert.match(store.seen[0], /^\/data-room\/wells\/sample\.las AWS4-HMAC-SHA256 Credential=FIXTUREKEY\//);
	const shown = JSON.stringify(result) + (await fs.readFile(inside("audit.jsonl"), "utf8"));
	for (const secret of [objectKey, locator, store.endpoint, "FIXTUREKEY"]) assert.ok(!shown.includes(secret), secret);
});
