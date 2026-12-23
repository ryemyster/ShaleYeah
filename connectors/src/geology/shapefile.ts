/**
 * Shapefiles (Esri's published "Shapefile Technical Description", 1998), as one zip archive with the
 * `.shp`, `.dbf` and, if there is one, `.prj` files of each layer.
 */
import type { SourceUnit } from "@shaleyeah/contracts";
import type { DatasetLayer } from "../plugins.js";
import { type Cell, datasetFormat, decodeAgencyText, decodeText, invalid, LayerBuilder } from "./dataset.js";
import { unzip } from "./zip.js";

const SHAPES: Record<number, string> = { 1: "Point", 3: "PolyLine", 5: "Polygon", 8: "MultiPoint", 31: "MultiPatch" };
const HEADER = 100;

type Shape = { type: string | null; bounds?: number[] };

/** The type and outer box of each shape. Types 11–18 and 21–28 only add heights or measures. */
function* shapes(file: Buffer): Generator<Shape> {
	if (file.length < HEADER || file.readInt32BE(0) !== 9994 || file.readInt32LE(28) !== 1000)
		invalid("this is not a .shp file");
	if (file.readInt32BE(24) * 2 !== file.length) invalid("the .shp file is cut short");
	for (let at = HEADER; at < file.length; ) {
		const start = at + 8;
		const end = start + file.readInt32BE(at + 4) * 2;
		if (end <= start || end > file.length) invalid("a shape is cut short");
		yield shapeAt(file.subarray(start, end));
		at = end;
	}
}

function shapeAt(record: Buffer): Shape {
	const code = record.readInt32LE(0);
	if (code === 0) return { type: null };
	const type = SHAPES[code === 31 ? code : code % 10] ?? invalid("a shape has an unknown type");
	const double = (index: number) => record.readDoubleLE(4 + index * 8);
	const [x, y] = [double(0), double(1)];
	return { type, bounds: type === "Point" ? [x, y, x, y] : [x, y, double(2), double(3)] };
}

interface DbfField {
	name: string;
	type: string;
	start: number;
	end: number;
}

/** What each field type holds. Shapefiles use only these; anything else is refused, not skipped. */
const VALUES: Record<string, (text: string) => Cell> = {
	C: (text) => text,
	N: number,
	F: number,
	L: (text) => (/^[TY]$/i.test(text) ? true : /^[FN]$/i.test(text) ? false : null),
	D: (text) =>
		/^\d{8}$/.test(text) ? new Date(`${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6)}T00:00:00Z`) : null,
};

function number(text: string): Cell {
	if (text === "" || text.startsWith("*")) return null;
	const value = Number(text);
	return Number.isFinite(value) ? value : invalid("a number field holds text");
}

function dbfFields(file: Buffer, headerLength: number): DbfField[] {
	const fields: DbfField[] = [];
	let start = 1;
	for (let at = 32; at + 32 <= headerLength && file[at] !== 0x0d; at += 32) {
		const name = decodeAgencyText(
			file.subarray(at, at + 11).subarray(0, (file.subarray(at, at + 11).indexOf(0) + 12) % 12),
		);
		const type = String.fromCharCode(file[at + 11]);
		if (!(type in VALUES)) invalid("a field has an unknown type");
		fields.push({ name: name.trim(), type, start, end: start + file[at + 16] });
		start += file[at + 16];
	}
	return fields;
}

/** The attribute table, one row per shape. A deleted row is `null`, so that the count still holds. */
function* attributes(file: Buffer, decode: (bytes: Uint8Array) => string): Generator<[string, Cell][] | null> {
	const [count, headerLength, rowLength] = [file.readUInt32LE(4), file.readUInt16LE(8), file.readUInt16LE(10)];
	if (!rowLength || file.length < headerLength + count * rowLength) invalid("the .dbf file is cut short");
	const fields = dbfFields(file, headerLength);
	for (let index = 0; index < count; index++) {
		const row = file.subarray(headerLength + index * rowLength, headerLength + (index + 1) * rowLength);
		if (row[0] === 0x2a) yield null;
		else
			yield fields.map(({ name, type, start, end }) => {
				const text = decode(row.subarray(start, end).filter((byte) => byte !== 0)).trim();
				return [name, VALUES[type](text)];
			});
	}
}

/** `.cpg` names the text encoding, as a label or a Windows code page number. */
function decoder(file: Buffer | undefined): (bytes: Uint8Array) => string {
	const label = file?.toString("latin1").trim();
	if (!label) return decodeAgencyText;
	const page = /\d+/.exec(label)?.[0];
	const encoding = page === "65001" ? "utf-8" : /^(ansi )?(cp)?\d{3,4}$/i.test(label) ? `windows-${page}` : label;
	return (bytes) => decodeText(bytes, encoding);
}

function layerOf(
	name: string,
	part: (extension: string) => Buffer | undefined,
	units: readonly SourceUnit[],
): DatasetLayer {
	const layer = new LayerBuilder(name);
	const positions = shapes(part("shp") ?? invalid("the .shp file is missing"));
	for (const row of attributes(part("dbf") ?? invalid("the .dbf file is missing"), decoder(part("cpg")))) {
		const { value: shape } = positions.next();
		if (!shape) invalid("there are more rows than shapes");
		if (!row) continue;
		layer.add(row);
		layer.locate(shape.type, shape.bounds);
	}
	if (!positions.next().done) invalid("there are more shapes than rows");
	// The name in the well-known text, such as NAD_1983_UTM_Zone_13N. Without a .prj it is unknown.
	return layer.finish(
		units,
		part("prj")
			?.toString("latin1")
			.match(/"([^"]+)"/)?.[1] ?? null,
	);
}

const USED = /\.(shp|dbf|prj|cpg|shx)$/i;

export const shapefileFormat = datasetFormat("shapefile", { id: "shapefile-map", version: "0.1.0" }, (bytes, units) => {
	const files = unzip(bytes);
	const byName = new Map([...files].map(([name, content]) => [name.toLowerCase(), content]));
	const layers = [...files.keys()]
		.filter((name) => /\.shp$/i.test(name))
		.map((name) => {
			const stem = name.slice(0, -3);
			const part = (extension: string) => byName.get(`${stem}${extension}`.toLowerCase());
			return layerOf(stem.slice(stem.lastIndexOf("/") + 1, -1), part, units);
		});
	return { kind: "map", title: null, layers, notRead: [...files.keys()].filter((name) => !USED.test(name)) };
});
