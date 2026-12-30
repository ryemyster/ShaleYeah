import type { SourceUnit } from "@shaleyeah/contracts";
import type {
	Dataset,
	DatasetField,
	DatasetLayer,
	DatasetValue,
	SourceDescriptor,
	SourceFormatProfile,
} from "../plugins.js";

/** One value as a reader finds it. */
export type Cell = DatasetValue | Date | Uint8Array;

const MAX_LAYERS = 64;
const MAX_FIELDS = 512;
export const MAX_ROWS = 1_000_000;
const MAX_TEXT = 200;
export const SAMPLE_ROWS = 5;
const POSITION = "(position)";

/** The file does not match its declared format, or is larger than a review can hold. */
export class DatasetError extends Error {}
export function invalid(reason: string): never {
	throw new DatasetError(reason);
}

class FieldSummary {
	private readonly types = new Map<DatasetField["type"], number>();
	/** Set for a column of IDs, whose digits are not an amount. */
	isText = false;
	private count = 0;
	private min = Infinity;
	private max = -Infinity;
	private mean = 0;
	add(value: Cell | undefined): void {
		if (value === null || value === undefined || value === "") return;
		const type = typeOf(value);
		this.types.set(type, (this.types.get(type) ?? 0) + 1);
		if (typeof value !== "number") return;
		this.count++;
		this.mean += (value - this.mean) / this.count;
		this.min = Math.min(this.min, value);
		this.max = Math.max(this.max, value);
	}
	describe(name: string, unit: string | null, rows: number): DatasetField {
		const kinds = [...this.types.keys()];
		const values = [...this.types.values()].reduce((sum, count) => sum + count, 0);
		const type = this.isText ? "text" : kinds.length > 1 ? "mixed" : (kinds[0] ?? "empty");
		const statistics = type === "number" ? { min: this.min, max: this.max, mean: this.mean } : null;
		return { name, type, unit, values, missing: rows - values, statistics };
	}
}

function typeOf(value: NonNullable<Cell>): DatasetField["type"] {
	if (value instanceof Date) return Number.isNaN(value.getTime()) ? invalid("a date is not valid") : "date";
	if (value instanceof Uint8Array) return "binary";
	if (typeof value === "number") return Number.isFinite(value) ? "number" : invalid("a number is not finite");
	return typeof value === "boolean" ? "boolean" : "text";
}

function shown(value: Cell | undefined): DatasetValue {
	// These files state no time zone, so none is shown.
	if (value instanceof Date) return value.toISOString().replace(/(T00:00:00)?(\.000)?Z$/, "");
	if (value instanceof Uint8Array) return `(${value.byteLength} bytes)`;
	if (typeof value === "string" && value.length > MAX_TEXT) return `${value.slice(0, MAX_TEXT)}…`;
	return value ?? null;
}

/** Collects one layer row by row, so that a large file is never held twice. */
export class LayerBuilder {
	private readonly summaries = new Map<string, FieldSummary>();
	private readonly sample: Record<string, DatasetValue>[] = [];
	private rows = 0;
	private readonly geometries: Record<string, number> = {};
	private empty = 0;
	/** Which of the first rows have no position. */
	private readonly unplaced = new Set<number>();
	private extent = [Infinity, Infinity, -Infinity, -Infinity];

	constructor(
		readonly name: string,
		fields: readonly string[] = [],
	) {
		for (const field of fields) this.field(field);
		if (this.summaries.size !== fields.length) invalid("two fields have the same name");
	}
	private field(name: string): FieldSummary {
		const known = this.summaries.get(name);
		if (known) return known;
		if (this.summaries.size >= MAX_FIELDS) invalid("too many fields");
		const created = new FieldSummary();
		this.summaries.set(name, created);
		return created;
	}
	add(row: Iterable<readonly [string, Cell]>): void {
		if (++this.rows > MAX_ROWS) invalid("too many rows");
		const values = new Map(row);
		for (const [name, value] of values) this.field(name).add(value);
		if (this.sample.length < SAMPLE_ROWS)
			this.sample.push(Object.fromEntries([...values].map(([name, value]) => [name, shown(value)])));
	}
	/** Turn a column back into the text it was read from. `rows` are the first rows, as text. */
	keepText(name: string, rows: Record<string, string>[]): void {
		this.field(name).isText = true;
		this.sample.forEach((row, index) => {
			row[name] = shown(rows[index][name]);
		});
	}
	/** The shape of the row that was added last, by type and outer bounds. Positions stay in the file. */
	locate(type: string | null, bounds?: readonly number[]): void {
		if (type === null || !bounds) {
			this.empty++;
			if (this.rows <= SAMPLE_ROWS) this.unplaced.add(this.rows - 1);
			return;
		}
		if (!bounds.every(Number.isFinite) || bounds[0] > bounds[2] || bounds[1] > bounds[3])
			invalid("a position is not valid");
		this.geometries[type] = (this.geometries[type] ?? 0) + 1;
		this.extent = this.extent.map((edge, index) => (index < 2 ? Math.min : Math.max)(edge, bounds[index]));
	}
	/** `stated` is what the file itself says. The operator's units only fill what it leaves open. */
	finish(
		units: readonly SourceUnit[],
		crs?: string | null,
		stated: { units?: ReadonlyMap<string, string>; facts?: Record<string, DatasetValue> } = {},
	): DatasetLayer {
		const declared = units.filter(({ origin }) => origin === "operator-declared");
		const unitOf = (field: string) =>
			stated.units?.get(field) ??
			declared.find((unit) => unit.field === `${this.name}.${field}` || unit.field === field)?.unit ??
			null;
		const fields = [...this.summaries].map(([name, summary]) => summary.describe(name, unitOf(name), this.rows));
		const { facts } = stated;
		const layer: DatasetLayer = {
			name: this.name,
			...(facts ? { facts } : {}),
			rows: this.rows,
			fields,
			sample: this.sample,
		};
		if (crs === undefined) return layer;
		const [minX, minY, maxX, maxY] = this.extent;
		const extent = Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
		// The count alone made a reader name the wrong row.
		const place = (index: number) => (this.unplaced.has(index) ? "no position in the file" : "in the file");
		const sample = this.sample.map((row, index) => (this.unplaced.size ? { ...row, [POSITION]: place(index) } : row));
		return { ...layer, sample, positions: { crs, geometries: this.geometries, empty: this.empty, extent } };
	}
}

/** The smallest box around `[x, y, x, y, …]`, or nothing if there are no positions. */
export function boundsOf(positions: Iterable<readonly [number, number]>): number[] | undefined {
	const box = [Infinity, Infinity, -Infinity, -Infinity];
	let any = false;
	for (const [x, y] of positions) {
		if (!Number.isFinite(x) || !Number.isFinite(y)) invalid("a position is not a number");
		any = true;
		box[0] = Math.min(box[0], x);
		box[1] = Math.min(box[1], y);
		box[2] = Math.max(box[2], x);
		box[3] = Math.max(box[3], y);
	}
	return any ? box : undefined;
}

/** A number as plain text writes it. */
export const NUMBER = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;
/** An ID such as `0420133` stays text, because a number would lose its zero. */
export const LEADING_ZERO = /^[-+]?0\d/;

/** One value of a format that holds only text. */
export function scalar(text: string): Cell {
	const value = text.trim();
	return NUMBER.test(value) && !LEADING_ZERO.test(value) ? Number(value) : value;
}

/** Agencies publish UTF-8 and older Windows text. Only the second accepts any byte. */
export function decodeAgencyText(bytes: Uint8Array): string {
	try {
		return decodeText(bytes);
	} catch {
		return decodeText(bytes, "windows-1252");
	}
}

export function decodeText(bytes: Uint8Array, encoding = "utf-8"): string {
	const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
	return text.includes("\0") ? invalid("the text holds a null byte") : text;
}

/** Whether a declared unit names a field that exists, and agrees with what the file says. */
function unitHolds({ field, unit }: SourceUnit, layers: readonly DatasetLayer[]): boolean {
	const named = layers.flatMap(({ name, fields }) =>
		fields.filter((item) => field === item.name || field === `${name}.${item.name}`),
	);
	return named.length > 0 && named.every((item) => item.unit === unit);
}

/** An installed profile for one of these formats. Few of them state units, so most units come from
 * the operator. */
export function datasetFormat(
	format: SourceFormatProfile["format"],
	parserRef: SourceFormatProfile["parserRef"],
	parse: (bytes: Uint8Array, units: readonly SourceUnit[]) => Omit<Dataset, "notRead"> & { notRead?: string[] },
): Required<SourceFormatProfile> {
	const describe = (bytes: Uint8Array, { units }: SourceDescriptor): Dataset => {
		const { kind, title, layers, notRead = [] } = parse(bytes, units);
		if (!layers.length || layers.length > MAX_LAYERS) invalid("the file has no layers, or too many");
		if (new Set(layers.map(({ name }) => name)).size !== layers.length) invalid("two layers have the same name");
		if (!units.every((unit) => unitHolds(unit, layers)))
			invalid("a declared unit has no such field, or differs from the file");
		return { kind, title, layers, notRead: notRead.slice(0, MAX_LAYERS) };
	};
	return {
		format,
		parserRef,
		describe,
		inspect: (bytes, source) => {
			describe(bytes, source);
			return source.units;
		},
	};
}
