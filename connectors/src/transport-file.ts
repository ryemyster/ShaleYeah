import { constants, type Stats } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { cancelled, reject } from "./errors.js";
import type { OpenTransport, PluginSettings, SourceListEntry, SourceTransport } from "./plugins.js";

const MAX_LISTED_FILES = 10_000;

function othersCanWrite(stat: Stats): boolean {
	return (stat.mode & 0o022) !== 0 || (process.getuid !== undefined && stat.uid !== process.getuid());
}

async function checkRoot(root: string): Promise<void> {
	if ((await fs.realpath(root)) !== root) reject("access_denied");
	const stat = await fs.lstat(root);
	if (!stat.isDirectory() || othersCanWrite(stat)) reject("access_denied");
}

/** Resolve a configured relative path without leaving the root or following a link. */
async function locate(root: string, locator: string): Promise<string> {
	if (path.isAbsolute(locator) || locator.split(/[\\/]/).includes("..")) reject("access_denied");
	const file = path.resolve(root, locator);
	if (!file.startsWith(`${root}${path.sep}`)) reject("access_denied");
	let parent = root;
	for (const segment of path.relative(root, file).split(path.sep)) {
		parent = path.join(parent, segment);
		const stat = await fs.lstat(parent);
		if (stat.isSymbolicLink() || (stat.isDirectory() && othersCanWrite(stat))) reject("access_denied");
	}
	return file;
}

function unchanged(before: Stats, after: Stats, current: Stats): boolean {
	return (
		after.size === before.size &&
		after.mtimeMs === before.mtimeMs &&
		after.ctimeMs === before.ctimeMs &&
		current.ino === before.ino &&
		current.dev === before.dev
	);
}

/** Read a file that must not change while it is read. */
async function readStable(file: string, maxBytes: number, signal: AbortSignal): Promise<Uint8Array> {
	const handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	try {
		const before = await handle.stat();
		if (!before.isFile() || !(before.mode & 0o444) || before.size < 1 || before.size > maxBytes)
			reject("source_unavailable");
		// One extra byte detects growth without allocating the entire permitted ceiling.
		const bytes = Buffer.alloc(before.size + 1);
		let length = 0;
		while (length < bytes.length) {
			cancelled(signal);
			const read = await handle.read(bytes, length, bytes.length - length, length);
			if (!read.bytesRead) break;
			length += read.bytesRead;
		}
		const stable = unchanged(before, await handle.stat(), await fs.stat(file));
		if (length !== before.size || !stable || (await fs.realpath(file)) !== file) reject("revision_mismatch");
		return bytes.subarray(0, length);
	} finally {
		await handle.close();
	}
}

/** Regular files below the root in a stable order. Links are skipped, never followed. */
async function filesUnder(root: string, signal: AbortSignal): Promise<string[]> {
	const found: string[] = [];
	const folders = [root];
	for (let folder = folders.pop(); folder !== undefined; folder = folders.pop()) {
		cancelled(signal);
		for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
			const full = path.join(folder, entry.name);
			if (entry.isDirectory()) folders.push(full);
			else if (entry.isFile()) found.push(path.relative(root, full).split(path.sep).join("/"));
			if (found.length > MAX_LISTED_FILES) reject("source_unavailable");
		}
	}
	return found.sort();
}

function open(settings: PluginSettings): OpenTransport {
	const root = settings.workspaceRoot;
	if (Object.keys(settings).join() !== "workspaceRoot" || typeof root !== "string" || !path.isAbsolute(root))
		reject("access_denied");
	if (!constants.O_NOFOLLOW) reject("unsupported_capability");
	return {
		async fetch(source, { maxBytes, signal }) {
			await checkRoot(root);
			const file = await locate(root, source.locator);
			cancelled(signal);
			const bytes = await readStable(file, maxBytes, signal);
			// A file has no revision of its own, so the operator's declaration stands.
			const { revision, asOf } = source.evidence;
			return { bytes, revision, asOf, revisionOrigin: "operator-declared" };
		},
		async list({ cursor, limit, signal }) {
			await checkRoot(root);
			const files = await filesUnder(root, signal);
			const start = cursor === null ? 0 : files.findIndex((name) => name > cursor);
			const names = start < 0 ? [] : files.slice(start, start + limit);
			const entries: SourceListEntry[] = await Promise.all(
				names.map(async (locator) => {
					const stat = await fs.lstat(path.join(root, locator));
					return { locator, revision: null, asOf: stat.mtime.toISOString(), byteLength: stat.size };
				}),
			);
			const last = names.at(-1);
			return { entries, nextCursor: last !== undefined && last !== files.at(-1) ? last : null };
		},
		names: (source, requested) => path.resolve(root, source.locator) === requested,
	};
}

/** Reads permitted files below one operator-owned folder (`settings.workspaceRoot`). */
export const operatorFileTransport: SourceTransport = {
	id: "operator-file",
	version: "0.1.0",
	sourceKinds: ["operator-file", "licensed-export"],
	open,
};
