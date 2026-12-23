/**
 * DLIS well logs (API RP 66, version 1). It reads which logs a file holds: each frame with its
 * channels, units, rows and ranges. A value is a sum of bytes here; what it means is for a person.
 */
import type { DatasetLayer } from "../plugins.js";
import { type Cell, datasetFormat, invalid, LayerBuilder } from "./dataset.js";

const LABEL = 80;

/** Record attributes: what a segment is, and what follows its content. */
const EXPLICIT = 0x80;
const CONTINUES = 0x20;
const ENCRYPTED = 0x10;
const CHECKSUM = 0x04;
const TRAILING_LENGTH = 0x02;
const PADDING = 0x01;

interface LogicalRecord {
	explicit: boolean;
	encrypted: boolean;
	type: number;
	body: Buffer;
}

interface Segment {
	attributes: number;
	type: number;
	body: Buffer;
}

/** The content of one segment, without what may follow it: padding, a checksum, a repeated length. */
function segmentAt(file: Buffer, at: number, next: number): Segment {
	const attributes = file[at + 2];
	let stop = next - (attributes & TRAILING_LENGTH ? 2 : 0) - (attributes & CHECKSUM ? 2 : 0);
	if (attributes & PADDING && !(attributes & ENCRYPTED)) stop -= file[stop - 1];
	if (stop < at + 4) invalid("a record segment is damaged");
	return { attributes, type: file[at + 3], body: file.subarray(at + 4, stop) };
}

/** Segments are packed into visible records, whose bounds mean nothing to the content. */
function* segments(file: Buffer): Generator<Segment> {
	for (let at = LABEL; at < file.length; ) {
		const end = at + file.readUInt16BE(at);
		if (file[at + 2] !== 0xff || end <= at + 4 || end > file.length) invalid("a visible record is damaged");
		for (at += 4; at < end; ) {
			const next = at + file.readUInt16BE(at);
			if (next < at + 16 || next > end) invalid("a record segment is damaged");
			yield segmentAt(file, at, next);
			at = next;
		}
	}
}

function* logicalRecords(file: Buffer): Generator<LogicalRecord> {
	let parts: Buffer[] = [];
	for (const { attributes, type, body } of segments(file)) {
		parts.push(body);
		if (attributes & CONTINUES) continue;
		const whole = parts.length > 1 ? Buffer.concat(parts) : body;
		yield { explicit: Boolean(attributes & EXPLICIT), encrypted: Boolean(attributes & ENCRYPTED), type, body: whole };
		parts = [];
	}
	if (parts.length) invalid("the last record is cut short");
}

type Value = number | bigint | string | null;

/** Reads the value types of appendix B. A type that has no plain number is read as its text or `null`. */
class Cursor {
	at = 0;
	constructor(private readonly bytes: Buffer) {}
	get done(): boolean {
		return this.at >= this.bytes.length;
	}
	private take(size: number): number {
		const start = this.at;
		this.at += size;
		if (this.at > this.bytes.length) invalid("a value is cut short");
		return start;
	}
	byte(): number {
		return this.bytes[this.take(1)];
	}
	/** One, two or four bytes; the first two bits say which. */
	varying(): number {
		const first = this.byte();
		if (first < 0x80) return first;
		if (first < 0xc0) return ((first & 0x3f) << 8) | this.byte();
		return ((first & 0x3f) << 24) | (this.byte() << 16) | (this.byte() << 8) | this.byte();
	}
	text(size = this.byte()): string {
		const start = this.take(size);
		return this.bytes.toString("latin1", start, start + size);
	}
	/** An object's name is unique together with its origin and copy number. */
	name(): string {
		return `${this.varying()}:${this.byte()}:${this.text()}`;
	}
	skip(size: number): null {
		this.take(size);
		return null;
	}
	value(code: number): Value {
		return (READERS[code] ?? invalid("a value has an unknown type"))(this);
	}
	number(size: number, read: (bytes: Buffer, at: number) => number): number {
		return read(this.bytes, this.take(size));
	}
}

/** IBM and VAX floats are not decoded: no public file that we found uses them for curves. */
const READERS: Record<number, (from: Cursor) => Value> = {
	1: (from) => from.skip(2),
	2: (from) => from.number(4, (bytes, at) => bytes.readFloatBE(at)),
	3: (from) => from.skip(8),
	4: (from) => from.skip(12),
	5: (from) => from.skip(4),
	6: (from) => from.skip(4),
	7: (from) => from.number(8, (bytes, at) => bytes.readDoubleBE(at)),
	8: (from) => from.skip(16),
	9: (from) => from.skip(24),
	10: (from) => from.skip(8),
	11: (from) => from.skip(16),
	12: (from) => from.number(1, (bytes, at) => bytes.readInt8(at)),
	13: (from) => from.number(2, (bytes, at) => bytes.readInt16BE(at)),
	14: (from) => from.number(4, (bytes, at) => bytes.readInt32BE(at)),
	15: (from) => from.byte(),
	16: (from) => from.number(2, (bytes, at) => bytes.readUInt16BE(at)),
	17: (from) => from.number(4, (bytes, at) => bytes.readUInt32BE(at)),
	18: (from) => from.varying(),
	19: (from) => from.text(),
	20: (from) => from.text(from.varying()),
	21: (from) => from.skip(8),
	22: (from) => from.varying(),
	23: (from) => from.name(),
	24: (from) => `${from.text()}:${from.name()}`,
	25: (from) => `${from.text()}:${from.name()}:${from.text()}`,
	26: (from) => from.byte(),
	27: (from) => from.text(),
};

interface Attribute {
	label: string;
	count: number;
	code: number;
	unit: string;
	values: Value[];
}
type Described = Map<string, Attribute>;

/** One component's fields; the low bits of its descriptor say which are given. */
function attribute(from: Cursor, descriptor: number, defaults: Attribute): Attribute {
	const label = descriptor & 0x10 ? from.text() : defaults.label;
	const count = descriptor & 0x08 ? from.varying() : defaults.count;
	const code = descriptor & 0x04 ? from.byte() : defaults.code;
	const unit = descriptor & 0x02 ? from.text() : defaults.unit;
	if (count > 65_536) invalid("an attribute is too long");
	const values = descriptor & 0x01 ? Array.from({ length: count }, () => from.value(code)) : defaults.values;
	return { label, count, code, unit, values };
}

const NOTHING: Attribute = { label: "", count: 1, code: 19, unit: "", values: [] };
const ROLE = { absent: 0, attribute: 1, invariant: 2, object: 3 };

/** A set: a template of attributes, and then objects that give a value for each of them. */
function readSet(body: Buffer): { type: string; objects: Map<string, Described> } {
	const from = new Cursor(body);
	const first = from.byte();
	if (first >> 5 < 5) invalid("a set has no header");
	const type = from.text();
	if (first & 0x08) from.text();
	const template: Attribute[] = [];
	const objects = new Map<string, Described>();
	let current: Described | undefined;
	let position = 0;
	while (!from.done) {
		const descriptor = from.byte();
		const role = descriptor >> 5;
		if (role === ROLE.object) {
			current = new Map(template.map((item) => [item.label, item]));
			objects.set(from.name(), current);
			position = 0;
		} else if (role > ROLE.object) invalid("a set holds an unknown component");
		else if (!current) template.push(attribute(from, descriptor, NOTHING));
		else {
			const item = template[position++] ?? invalid("an object has too many attributes");
			if (role === ROLE.absent) current.delete(item.label);
			else current.set(item.label, attribute(from, descriptor, item));
		}
	}
	return { type, objects };
}

const plainName = (name: string) => name.slice(name.indexOf(":", name.indexOf(":") + 1) + 1);
const firstOf = (object: Described | undefined, label: string): string | number | null => {
	const value = object?.get(label)?.values[0] ?? null;
	return typeof value === "string" ? value.trim() : typeof value === "number" ? value : null;
};

interface Channel {
	field: string;
	unit: string | null;
	code: number;
	size: number;
}
interface Frame {
	channels: Channel[];
	layer: LayerBuilder;
	facts: Record<string, string | number | null>;
}

/** The parts of one logical file that say how to read its frames. */
class LogicalFile {
	private origin: Described | undefined;
	private readonly channels = new Map<string, Described>();
	private readonly definitions = new Map<string, Described>();
	readonly frames = new Map<string, Frame>();
	constructor(private readonly number: number) {}

	add(body: Buffer): void {
		const { type, objects } = readSet(body);
		if (type === "ORIGIN") this.origin ??= [...objects.values()][0];
		const target = type === "CHANNEL" ? this.channels : type === "FRAME" ? this.definitions : undefined;
		for (const [name, object] of objects) target?.set(name, object);
	}
	private channel(name: string): Channel {
		const object = this.channels.get(name) ?? invalid("a frame names an unknown channel");
		const code = firstOf(object, "REPRESENTATION-CODE");
		const sizes = object.get("DIMENSION")?.values ?? [];
		const size = sizes.reduce<number>((product, value) => product * Number(value), 1);
		if (typeof code !== "number" || !(size >= 1 && size <= 1_048_576)) invalid("a channel is not complete");
		const unit = firstOf(object, "UNITS");
		return { field: plainName(name), unit: unit === null ? null : String(unit), code: Number(code), size };
	}
	private frame(name: string): Frame {
		const known = this.frames.get(name);
		if (known) return known;
		const object = this.definitions.get(name) ?? invalid("data comes before its frame");
		const channels = (object.get("CHANNELS")?.values ?? []).map((value) => this.channel(String(value)));
		const layer = new LayerBuilder(
			`${this.number}/${plainName(name)}`,
			channels.map(({ field }) => field),
		);
		const facts = {
			well: firstOf(this.origin, "WELL-NAME"),
			field: firstOf(this.origin, "FIELD-NAME"),
			company: firstOf(this.origin, "COMPANY"),
			indexType: firstOf(object, "INDEX-TYPE"),
			direction: firstOf(object, "DIRECTION"),
		};
		const created = { channels, layer, facts };
		this.frames.set(name, created);
		return created;
	}
	/** One row: the frame's name, a counter, and then every channel's values in order. */
	addRow(body: Buffer): void {
		const from = new Cursor(body);
		const { channels, layer } = this.frame(from.name());
		from.varying();
		const row = channels.map(({ field, code, size }) => {
			const start = from.at;
			const value = from.value(code);
			for (let index = 1; index < size; index++) from.value(code);
			return [field, size > 1 ? body.subarray(start, from.at) : (value as Cell)] as const;
		});
		layer.add(row);
	}
	withoutRows(): string[] {
		const empty = [...this.definitions.keys()].filter((name) => !this.frames.has(name));
		return empty.map((name) => `${this.number}/${plainName(name)} (no rows)`);
	}
	finish(units: Parameters<LayerBuilder["finish"]>[0]): DatasetLayer[] {
		return [...this.frames.values()].map(({ channels, layer, facts }) => {
			const stated = new Map(channels.flatMap(({ field, unit }) => (unit ? [[field, unit] as const] : [])));
			return layer.finish(units, undefined, { units: stated, facts });
		});
	}
}

const FILE_HEADER = 0;
const FRAME_DATA = 0;

/** Several logical files can follow each other in one file. Each starts with its own header. */
function logicalFiles(file: Buffer): { files: LogicalFile[]; encrypted: number } {
	const files: LogicalFile[] = [];
	let encrypted = 0;
	for (const record of logicalRecords(file)) {
		// Some files leave out the first header.
		if (!files.length || (record.explicit && record.type === FILE_HEADER))
			files.push(new LogicalFile(files.length + 1));
		const current = files[files.length - 1];
		if (record.encrypted) encrypted++;
		else if (record.explicit) current.add(record.body);
		else if (record.type === FRAME_DATA) current.addRow(record.body);
	}
	return { files, encrypted };
}

export const dlisFormat = datasetFormat("dlis", { id: "dlis-log", version: "0.1.0" }, (bytes, units) => {
	const file = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (!/^V1\.\d\dRECORD$/.test(file.toString("latin1", 4, 15))) invalid("this is not a DLIS file");
	const { files, encrypted } = logicalFiles(file);
	const layers = files.flatMap((item) => item.finish(units));
	const notRead = files.flatMap((item) => item.withoutRows());
	if (encrypted) notRead.unshift(`encrypted records: ${encrypted}`);
	return { kind: "log", title: null, layers, notRead };
});
