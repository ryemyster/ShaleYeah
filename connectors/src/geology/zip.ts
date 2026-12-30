import { crc32, inflateRawSync } from "node:zlib";
import { invalid } from "./dataset.js";

const MAX_ENTRIES = 256;
/** The largest yearly state file seen holds 158 MB. */
const MAX_TOTAL = 268_435_456;
const END = 0x06054b50;
const ENTRY = 0x02014b50;
const LOCAL = 0x04034b50;

export const isZip = (bytes: Uint8Array) => bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;

/** Text tables, as agencies name them in an archive. */
export const isTable = (name: string) => /\.(csv|txt|tsv|dat)$/i.test(name);
/** `folder/wells.shp` is `wells`. */
export const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]*$/, "");

/** Read the central directory only, and refuse anything that a plain archive does not need. */
function directory(archive: Buffer) {
	const from = Math.max(0, archive.length - 65_557);
	const end = archive.subarray(from).lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
	if (end < 0 || archive.length < from + end + 22 || archive.readUInt32LE(from + end) !== END)
		invalid("not a zip archive");
	const count = archive.readUInt16LE(from + end + 10);
	let at = archive.readUInt32LE(from + end + 16);
	if (!count || count > MAX_ENTRIES) invalid("the archive is empty, or holds too many files");
	const entries = [];
	for (let index = 0; index < count; index++) {
		if (archive.readUInt32LE(at) !== ENTRY) invalid("the archive's directory is damaged");
		const flags = archive.readUInt16LE(at + 8);
		const nameLength = archive.readUInt16LE(at + 28);
		const name = archive.toString(flags & 0x800 ? "utf8" : "latin1", at + 46, at + 46 + nameLength);
		if (flags & 1) invalid("the archive is encrypted");
		if (name.startsWith("/") || name.includes("\\") || name.split("/").includes(".."))
			invalid("a file name leaves the archive");
		entries.push({
			name,
			method: archive.readUInt16LE(at + 10),
			checksum: archive.readUInt32LE(at + 16),
			packed: archive.readUInt32LE(at + 20),
			size: archive.readUInt32LE(at + 24),
			offset: archive.readUInt32LE(at + 42),
		});
		at += 46 + nameLength + archive.readUInt16LE(at + 30) + archive.readUInt16LE(at + 32);
	}
	return entries.filter(({ name }) => !name.endsWith("/"));
}

/** The files of a zip archive, by name. The limits hold for what the files really unpack to. */
export function unzip(bytes: Uint8Array): Map<string, Buffer> {
	const archive = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const files = new Map<string, Buffer>();
	let left = MAX_TOTAL;
	for (const { name, method, checksum, packed, size, offset } of directory(archive)) {
		if (archive.readUInt32LE(offset) !== LOCAL) invalid("the archive is damaged");
		const start = offset + 30 + archive.readUInt16LE(offset + 26) + archive.readUInt16LE(offset + 28);
		const data = archive.subarray(start, start + packed);
		if (data.length !== packed || size > left || files.has(name)) invalid("the archive is damaged or too large");
		if (method !== 0 && method !== 8) invalid("the archive uses an unknown compression");
		const content = method ? inflateRawSync(data, { maxOutputLength: Math.max(1, size) }) : Buffer.from(data);
		if (content.length !== size || crc32(content) !== checksum) invalid("a file in the archive is damaged");
		left -= size;
		files.set(name, content);
	}
	return files;
}
