/**
 * Local stand-ins for the network transports (#819): a throwaway certificate authority, an
 * HTTPS server and an SFTP server, all on loopback. Keys are made for each run and deleted
 * with it, so no private key is ever stored in the repository.
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash, generateKeyPairSync } from "node:crypto";
import fs from "node:fs/promises";
import type { IncomingMessage, RequestListener } from "node:http";
import https from "node:https";
import net, { type AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import type { TestContext } from "node:test";
import ssh2 from "ssh2";
import type { SourceDescriptor } from "../../src/index.js";

export async function temporaryFolder(t: TestContext): Promise<string> {
	const folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "connector-network-")));
	t.after(() => fs.rm(folder, { recursive: true, force: true }));
	return folder;
}

export interface Certificate {
	cert: string;
	key: string;
}
export interface Authority {
	folder: string;
	caFile: string;
	issue(name: string, subjectAltName: string): Promise<Certificate>;
}

const EC = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes"];

/** A certificate authority that exists only for this test. */
export async function authority(t: TestContext): Promise<Authority> {
	const folder = await temporaryFolder(t);
	const openssl = (...args: string[]) => execFileSync("openssl", args, { cwd: folder, stdio: "pipe" });
	openssl("req", "-x509", ...EC, "-days", "2", "-subj", "/CN=Fixture CA", "-keyout", "ca.key", "-out", "ca.pem");
	return {
		folder,
		caFile: path.join(folder, "ca.pem"),
		async issue(name, subjectAltName) {
			const file = (suffix: string) => path.join(folder, `${name}.${suffix}`);
			openssl("req", "-new", ...EC, "-subj", `/CN=${name}`, "-keyout", file("key"), "-out", file("csr"));
			await fs.writeFile(file("ext"), `subjectAltName=${subjectAltName}\n`);
			const signing = ["-CA", "ca.pem", "-CAkey", "ca.key", "-CAcreateserial", "-days", "2", "-extfile", file("ext")];
			openssl("x509", "-req", "-in", file("csr"), ...signing, "-out", file("pem"));
			return { cert: await fs.readFile(file("pem"), "utf8"), key: await fs.readFile(file("key"), "utf8") };
		},
	};
}

export interface FakeHttps {
	/** For example https://localhost:51234 */
	origin: string;
	port: number;
	requests: IncomingMessage[];
	/** TCP connections, counted before TLS, to prove that a refused location is never contacted. */
	connections: () => number;
}

export async function httpsServer(
	t: TestContext,
	options: https.ServerOptions,
	respond: RequestListener,
): Promise<FakeHttps> {
	const requests: IncomingMessage[] = [];
	let connections = 0;
	const server = https.createServer(options, (request, response) => {
		requests.push(request);
		respond(request, response);
	});
	server.on("connection", () => connections++);
	server.on("tlsClientError", () => {});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	t.after(() => {
		server.closeAllConnections();
		server.close();
	});
	const { port } = server.address() as AddressInfo;
	return { origin: `https://localhost:${port}`, port, requests, connections: () => connections };
}

export const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** A configured source for the plug-in checks, which look only at where it is. */
export function sourceAt(locator: string, bytes: Uint8Array): SourceDescriptor {
	return {
		sourceKind: "licensed-export",
		format: "las",
		locator,
		jurisdiction: "US-TX",
		units: [],
		accessNotes: "Fixture",
		licenseNotes: "Fixture",
		evidence: {
			id: "evidence.network",
			uri: "urn:example:network",
			hash: { algorithm: "sha256", value: digest(bytes) },
			revision: "r1",
			asOf: "2026-10-07T12:00:00Z",
			accessClassification: "restricted",
			usagePolicy: { id: "policy.fixture", version: "r1" },
		},
	};
}

export const las = Buffer.from(
	"~V\nVERS. 2.0\nWRAP. NO\n~W\nNULL. -999.25\n~C\nDEPT.FT : depth\nGR.GAPI : gamma\n~A\n0 1.5\n1 2.5\n",
);

/** A new key in the format that OpenSSH and ssh2 read. */
export function sshKey(): string {
	const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
	return privateKey.export({ type: "pkcs1", format: "pem" }).toString();
}

const { Server, utils } = ssh2;
const { STATUS_CODE } = utils.sftp;

/** The fingerprint that `ssh-keygen -lf` prints for a host key. */
export function fingerprint(privateKey: string): string {
	const parsed = utils.parseKey(privateKey);
	if (parsed instanceof Error) throw parsed;
	return `SHA256:${createHash("sha256").update(parsed.getPublicSSH()).digest("base64").replace("=", "")}`;
}

export interface FakeSftp {
	port: number;
	hostKey: string;
	/** Every sign-in attempt that carried a credential. */
	attempts: string[];
	connections: () => number;
	/** Set to stop answering read requests, as a stalled server would. */
	stall: { reads: boolean };
}

/** An SFTP server holding `files`; `links` maps a path to where it really is. */
export async function sftpServer(
	t: TestContext,
	options: {
		username: string;
		password?: string;
		publicKey?: Buffer;
		files: Record<string, Buffer>;
		links?: Record<string, string>;
	},
): Promise<FakeSftp> {
	const key = sshKey();
	const { files, links = {} } = options;
	const attempts: string[] = [];
	const stall = { reads: false };
	const sockets = new Set<ssh2.Connection>();
	let connections = 0;
	const server = new Server({ hostKeys: [key] }, (client) => {
		connections++;
		sockets.add(client);
		client.on("error", () => {});
		client.on("close", () => sockets.delete(client));
		client.on("authentication", (attempt) => {
			if (attempt.method !== "none") attempts.push(attempt.method);
			const known =
				attempt.username === options.username &&
				((attempt.method === "password" && attempt.password === options.password) ||
					(attempt.method === "publickey" && options.publicKey?.equals(attempt.key.data)));
			if (known) attempt.accept();
			else attempt.reject(["password", "publickey"]);
		});
		client.on("session", (accept) => {
			accept().on("sftp", (acceptSftp) => serve(acceptSftp(), files, links, stall));
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	t.after(() => {
		for (const client of sockets) client.end();
		server.close();
	});
	const { port } = server.address() as AddressInfo;
	return { port, hostKey: fingerprint(key), attempts, connections: () => connections, stall };
}

function serve(
	sftp: ssh2.SFTPWrapper,
	files: Record<string, Buffer>,
	links: Record<string, string>,
	stall: FakeSftp["stall"],
): void {
	const handles: Buffer[] = [];
	const opened = (handle: Buffer) => handles[handle.readUInt32BE(0)];
	sftp.on("REALPATH", (id, name) => {
		const target = links[name] ?? name.replace(/(.)\/$/, "$1");
		sftp.name(id, [{ filename: target, longname: target, attrs: {} as ssh2.Attributes }]);
	});
	sftp.on("OPEN", (id, name) => {
		if (!files[name]) return sftp.status(id, STATUS_CODE.NO_SUCH_FILE);
		const handle = Buffer.alloc(4);
		handle.writeUInt32BE(handles.push(files[name]) - 1);
		return sftp.handle(id, handle);
	});
	sftp.on("FSTAT", (id, handle) => {
		const size = opened(handle).byteLength;
		sftp.attrs(id, { mode: 0o100600, uid: 0, gid: 0, size, atime: 0, mtime: 0 });
	});
	sftp.on("READ", (id, handle, offset, length) => {
		if (stall.reads) return;
		const bytes = opened(handle).subarray(offset, offset + length);
		if (bytes.byteLength) sftp.data(id, bytes);
		else sftp.status(id, STATUS_CODE.EOF);
	});
	sftp.on("CLOSE", (id) => sftp.status(id, STATUS_CODE.OK));
}

/** The system's own OpenSSH server: loopback only, read-only files, one throwaway key, and
 * stopped with the test. It shows that the transport works with software we did not write. */
export async function openSshServer(t: TestContext) {
	const folder = await temporaryFolder(t);
	const file = (name: string) => path.join(folder, name);
	const keygen = (...args: string[]) => execFileSync("ssh-keygen", args, { encoding: "utf8" });
	for (const name of ["host", "client"]) keygen("-q", "-t", "ed25519", "-N", "", "-f", file(name));
	await fs.copyFile(file("client.pub"), file("authorized"));
	await fs.mkdir(file("room"));
	const probe = net.createServer();
	await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
	const { port } = probe.address() as AddressInfo;
	await new Promise((resolve) => probe.close(resolve));
	const settings = [
		`ListenAddress 127.0.0.1:${port}`,
		`HostKey ${file("host")}`,
		`AuthorizedKeysFile ${file("authorized")}`,
		"PasswordAuthentication no",
		"KbdInteractiveAuthentication no",
		"StrictModes no",
		"PidFile none",
		"Subsystem sftp internal-sftp",
		"ForceCommand internal-sftp -R",
	];
	await fs.writeFile(file("config"), `${settings.join("\n")}\n`);
	const server = spawn("/usr/sbin/sshd", ["-D", "-e", "-f", file("config")], { stdio: ["ignore", "ignore", "pipe"] });
	t.after(() => void server.kill());
	await new Promise<void>((resolve, fail) => {
		server.once("exit", () => fail(new Error("OpenSSH did not start")));
		server.stderr.on("data", (line) => String(line).includes("Server listening") && resolve());
	});
	return {
		port,
		room: file("room"),
		username: os.userInfo().username,
		clientKey: await fs.readFile(file("client"), "utf8"),
		hostKey: keygen("-lf", file("host.pub")).split(" ")[1],
	};
}
