import { createHash } from "node:crypto";
import net from "node:net";
import ssh2, { type SFTPWrapper, type Stats } from "ssh2";
import { cancelled, reject, SourceAccessError, SourceAuthenticationError } from "./errors.js";
import { allowedLocations, connectHost, filePath, guardedLookup, network, permittedLocations } from "./network.js";
import type { OpenTransport, PluginSettings, SourceTransport } from "./plugins.js";
import { listOf, matching, oneOf, printable, readSettings } from "./settings.js";

const PACKET_BYTES = 32_768;
const PACKETS_AT_ONCE = 32;

type Callback<T> = (error: Error | null | undefined, value: T) => void;
const ask = <T>(run: (done: Callback<T>) => unknown) =>
	new Promise<T>((resolve, fail) => void run((error, value) => (error ? fail(error) : resolve(value))));

interface Login {
	username: string;
	secret: { password: string } | { privateKey: string };
	hostKeys: readonly string[];
}

/** Check the key before connecting, so that an unusable one never reaches the network. */
function loginSecret(kind: "password" | "private-key", value: string): Login["secret"] {
	if (kind === "password") return { password: value };
	if (ssh2.utils.parseKey(value) instanceof Error) reject("access_denied");
	return { privateKey: value };
}

/** Connect, prove which server it is, then sign in. The server's key is checked first, so a
 * credential is never sent to a machine that only claims to be the data room. */
function signIn(client: ssh2.Client, sock: net.Socket, login: Login): Promise<SFTPWrapper> {
	const { username, secret, hostKeys } = login;
	return new Promise((resolve, fail) => {
		client.on("ready", () => client.sftp((error, sftp) => (error ? fail(error) : resolve(sftp))));
		client.on("close", () => fail(new SourceAccessError("source_unavailable")));
		client.on("error", (error: Error & { level?: string }) =>
			fail(error.level === "client-authentication" ? new SourceAuthenticationError() : error),
		);
		client.connect({
			sock,
			username,
			...secret,
			// The caller's signal closes the socket at the deadline.
			readyTimeout: 0,
			algorithms: { serverHostKey: { remove: ["ssh-rsa"], append: [], prepend: [] } },
			hostVerifier: (key: Buffer) => {
				const print = createHash("sha256").update(key).digest("base64").replace("=", "");
				const trusted = hostKeys.includes(`SHA256:${print}`);
				if (!trusted) fail(new SourceAccessError("access_denied"));
				return trusted;
			},
		});
	});
}

/** Read exactly `length` bytes at `offset`; a server may answer with fewer at a time. */
async function fill(sftp: SFTPWrapper, handle: Buffer, target: Buffer, offset: number, length: number): Promise<void> {
	for (let done = 0; done < length; ) {
		const at = offset + done;
		const read = await ask<number>((reply) => sftp.read(handle, target, at, length - done, at, reply));
		done += read || reject("source_unavailable");
	}
}

async function readFile(sftp: SFTPWrapper, file: string, folder: string, maxBytes: number): Promise<Buffer> {
	const [actual, root] = await Promise.all(
		[file, folder].map((name) => ask<string>((reply) => sftp.realpath(name, reply))),
	);
	// A link on the server must not lead out of the permitted folder.
	if (!actual.startsWith(root.endsWith("/") ? root : `${root}/`)) reject("access_denied");
	const handle = await ask<Buffer>((reply) => sftp.open(actual, "r", reply));
	const stat = await ask<Stats>((reply) => sftp.fstat(handle, reply));
	if (!stat.isFile() || stat.size < 1 || stat.size > maxBytes) reject("source_unavailable");
	const bytes = Buffer.alloc(stat.size);
	const offsets = Array.from({ length: Math.ceil(stat.size / PACKET_BYTES) }, (_, index) => index * PACKET_BYTES);
	while (offsets.length)
		await Promise.all(
			offsets
				.splice(0, PACKETS_AT_ONCE)
				.map((offset) => fill(sftp, handle, bytes, offset, Math.min(PACKET_BYTES, stat.size - offset))),
		);
	return bytes;
}

function open(settings: PluginSettings): OpenTransport {
	const chosen = readSettings(
		settings,
		{
			allowedLocations,
			username: printable,
			signIn: oneOf("password", "private-key"),
			hostKeys: listOf(matching(/^SHA256:[A-Za-z0-9+/]{43}$/)),
		},
		{ network },
	);
	const { folders, locate } = permittedLocations(chosen.allowedLocations, "sftp:");
	// The host keys belong to one server, so one connector reads from one server.
	if (new Set(folders.map(({ host }) => host)).size !== 1) reject("access_denied");
	return {
		async fetch(source, { maxBytes, credential, signal }) {
			const { url, folder } = locate(source.locator);
			const file = filePath(url);
			if (credential?.kind !== "secret") return reject("access_denied");
			const { username, hostKeys, network: allowed = "public" } = chosen;
			const secret = loginSecret(chosen.signIn, credential.value);
			const host = connectHost(url, allowed);
			cancelled(signal);
			const port = Number(url.port || 22);
			const socket = net.connect({ host, port, lookup: guardedLookup(allowed), signal });
			// The client reports connection errors; this listener covers the moments when it is not attached.
			socket.on("error", () => {});
			const client = new ssh2.Client();
			try {
				const sftp = await signIn(client, socket, { username, secret, hostKeys });
				const bytes = await readFile(sftp, file, decodeURIComponent(folder.pathname), maxBytes);
				const { revision, asOf } = source.evidence;
				return { bytes, revision, asOf, revisionOrigin: "operator-declared" };
			} catch (error) {
				// Library errors can name hosts, users and paths, so only a code leaves.
				const safe = error instanceof SourceAccessError || error instanceof SourceAuthenticationError;
				throw safe ? error : new SourceAccessError("source_unavailable");
			} finally {
				client.destroy();
				socket.destroy();
			}
		},
	};
}

/** Reads files from one SFTP server. A locator is `sftp://host/path`, below one of
 * `settings.allowedLocations`; the credential is a password or a private key. */
export const sftpTransport: SourceTransport = {
	id: "sftp",
	version: "0.1.0",
	sourceKinds: ["operator-file", "licensed-export"],
	open,
};
