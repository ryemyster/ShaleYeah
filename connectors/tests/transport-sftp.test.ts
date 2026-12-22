import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { type TestContext, test } from "node:test";
import ssh2 from "ssh2";
import { checkTransport } from "../src/conformance.js";
import { type PluginSettings, SourceAccessError, type SourceCredential } from "../src/index.js";
import { sftpTransport } from "../src/transport-sftp.js";
import { fingerprint, las, openSshServer, sftpServer, sourceAt, sshKey } from "./support/servers.js";

const denied = { code: "access_denied" };
const unavailable = { code: "source_unavailable" };
const password: SourceCredential = { kind: "secret", value: "fixture-password" };
// Larger than one SFTP packet and one read window, so that reassembly is exercised.
const large = randomBytes(3_000_001);

async function dataRoom(t: TestContext) {
	const clientKey = sshKey();
	const parsed = ssh2.utils.parseKey(clientKey);
	assert.ok(!(parsed instanceof Error));
	const server = await sftpServer(t, {
		username: "geologist",
		password: "fixture-password",
		publicKey: parsed.getPublicSSH(),
		files: {
			"/room/well 1.las": las,
			"/room/large.las": large,
			"/private/other.las": las,
			"/room/empty.las": Buffer.alloc(0),
		},
		links: { "/room/link.las": "/private/other.las" },
	});
	const base = `sftp://localhost:${server.port}`;
	const settings = {
		allowedLocations: [`${base}/room/`],
		username: "geologist",
		signIn: "password",
		hostKeys: [server.hostKey],
		network: "loopback",
	};
	const read = (
		changes: PluginSettings = {},
		{ locator = `${base}/room/well%201.las`, credential = password, maxBytes = las.byteLength, ms = 10_000 } = {},
	) =>
		sftpTransport.open({ ...settings, ...changes }).fetch(sourceAt(locator, las), {
			maxBytes,
			credential,
			signal: AbortSignal.timeout(ms),
		});
	return { base, clientKey, read, server, settings };
}

test("the SFTP transport passes conformance", async (t) => {
	const { base, settings } = await dataRoom(t);
	await checkTransport(sftpTransport, {
		settings,
		source: sourceAt(`${base}/room/well%201.las`, las),
		expected: las,
		credential: password,
		refused: { kind: "secret", value: "old-password" },
		denied: [
			`${base}/room/missing.las`,
			`${base}/room/empty.las`,
			`${base}/room/link.las`,
			`${base}/room/../private/other.las`,
			`${base}/private/other.las`,
			`${base}/room/`,
			"sftp://other.example:22/room/well.las",
			"/room/well 1.las",
		],
	});
});

test("a file larger than one read window arrives intact", async (t) => {
	const { base, read } = await dataRoom(t);
	const result = await read({}, { locator: `${base}/room/large.las`, maxBytes: large.byteLength });
	assert.ok(large.equals(result.bytes));
	assert.deepEqual([result.revision, result.revisionOrigin], ["r1", "operator-declared"]);
});

test("a private key can sign in", async (t) => {
	const { clientKey, read, server } = await dataRoom(t);
	await read({ signIn: "private-key" }, { credential: { kind: "secret", value: clientKey } });
	assert.ok(server.attempts.every((method) => method === "publickey"));
	await assert.rejects(read({ signIn: "private-key" }, { credential: { kind: "secret", value: sshKey() } }), {
		name: "SourceAuthenticationError",
	});
	const before = server.connections();
	await assert.rejects(read({ signIn: "private-key" }), (error: Error) => {
		assert.ok(error instanceof SourceAccessError && !`${error.stack}`.includes("fixture-password"));
		return true;
	});
	assert.equal(server.connections(), before, "an unusable key never reaches the network");
});

test("a server with another host key never receives a credential", async (t) => {
	const { read, server } = await dataRoom(t);
	await assert.rejects(read({ hostKeys: [fingerprint(sshKey())] }), denied);
	assert.equal(server.attempts.length, 0);
	await read({ hostKeys: [fingerprint(sshKey()), server.hostKey] });
});

test("a refused location or network is not contacted", async (t) => {
	const { base, read, server } = await dataRoom(t);
	await assert.rejects(read({}, { locator: `${base}/private/other.las` }), denied);
	await assert.rejects(read({ network: "public" }), denied);
	const byAddress = `sftp://127.0.0.1:${server.port}/room/`;
	const target = { locator: `${byAddress}well%201.las` };
	await assert.rejects(read({ network: "private", allowedLocations: [byAddress] }, target), denied);
	assert.equal(server.connections(), 0);
});

test("a stalled or unreachable server is abandoned at the deadline", async (t) => {
	const { read, server } = await dataRoom(t);
	server.stall.reads = true;
	const started = performance.now();
	await assert.rejects(read({}, { ms: 500 }), unavailable);
	assert.ok(performance.now() - started < 5_000);
	const nobody = "sftp://localhost:1/room/";
	await assert.rejects(read({ allowedLocations: [nobody] }, { locator: `${nobody}well.las` }), unavailable);
});

const openSsh = {
	skip: process.env.SFTP_OPENSSH_CHECK !== "1" && "set SFTP_OPENSSH_CHECK=1 to use the system's OpenSSH",
};
test("the transport passes conformance against OpenSSH", openSsh, async (t) => {
	const { clientKey, hostKey, port, room, username } = await openSshServer(t);
	await fs.writeFile(path.join(room, "large file.las"), large);
	await fs.symlink("/etc/hosts", path.join(room, "link.las"));
	const base = `sftp://127.0.0.1:${port}${room}/`;
	await checkTransport(sftpTransport, {
		settings: { allowedLocations: [base], username, signIn: "private-key", hostKeys: [hostKey], network: "loopback" },
		source: sourceAt(`${base}large%20file.las`, large),
		expected: large,
		credential: { kind: "secret", value: clientKey },
		refused: { kind: "secret", value: sshKey() },
		denied: [`${base}missing.las`, `${base}link.las`, `sftp://127.0.0.1:${port}/etc/hosts`],
	});
});

test("missing, unknown or unsafe settings stop startup", () => {
	const valid = {
		allowedLocations: ["sftp://data.example/room/"],
		username: "geologist",
		signIn: "password",
		hostKeys: [`SHA256:${"A".repeat(43)}`],
	};
	assert.ok(sftpTransport.open(valid));
	const unsafe: PluginSettings[] = [
		{ hostKeys: undefined },
		{ hostKeys: [] },
		{ hostKeys: ["MD5:aa:bb"] },
		{ username: "" },
		{ signIn: "none" },
		{ allowedLocations: ["ftp://data.example/room/"] },
		{ allowedLocations: ["sftp://data.example/room/", "sftp://second.example/room/"] },
		{ password: "must-not-be-here" },
	];
	for (const changes of unsafe)
		assert.throws(() => sftpTransport.open({ ...valid, ...changes }), SourceAccessError, JSON.stringify(changes));
});
