import type { SourceUnit } from "@shaleyeah/contracts";
import { parse } from "csv-parse/sync";
import type { DatasetLayer } from "../plugins.js";
import {
	type Cell,
	datasetFormat,
	decodeAgencyText,
	invalid,
	LayerBuilder,
	LEADING_ZERO,
	NUMBER,
	SAMPLE_ROWS,
	scalar,
} from "./dataset.js";
import { xmlEvents } from "./xml.js";
import { baseName, isZip, unzip } from "./zip.js";

/** `relax_quotes` leaves the outer quotes on a value that holds quotes itself. */
const unquoted = (value: string) => value.trim().replace(/^"(.*)"$/s, "$1");

interface TableReader {
	start(fields: string[], hasHeader: boolean): void;
	row(values: (readonly [field: string, value: string])[]): void;
}

/** The rows are taken one by one while the text is read, so that only the text itself is held. */
function eachRow(bytes: Uint8Array, reader: TableReader): void {
	const content = decodeAgencyText(bytes);
	const firstLine = content.slice(0, content.search(/[\r\n]|$/));
	const [delimiter] = [",", "\t", "|", ";"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length);
	let names: string[] | undefined;
	let rows = 0;
	const take = (row: string[]) => {
		if (!names) {
			const fields = row.map(unquoted);
			// Some agencies publish the column names on a web page only. A name is never a plain number.
			const hasHeader = !fields.some((field) => NUMBER.test(field));
			if (hasHeader && !fields.every(Boolean)) invalid("the table needs a header row and data");
			names = hasHeader ? fields : fields.map((_, index) => `column_${index + 1}`);
			reader.start(names, hasHeader);
			if (hasHeader) return null;
		}
		const fields = names;
		reader.row(row.map((value, index) => [fields[index], unquoted(value)] as const));
		rows++;
		return null;
	};
	// Published files hold values such as "Mississippi "Chat"". A row that this splits wrongly has
	// another number of columns, and the file is then refused.
	const options = { bom: true, skip_empty_lines: true, max_record_size: 1_048_576, relax_quotes: true };
	parse(content, { ...options, delimiter, on_record: take });
	if (!rows) invalid("the table needs a header row and data");
}

function delimitedLayer(name: string, bytes: Uint8Array, units: readonly SourceUnit[]): DatasetLayer {
	const first: Record<string, string>[] = [];
	const ids = new Set<string>();
	let layer = new LayerBuilder(name);
	let facts: Record<string, string> | undefined;
	eachRow(bytes, {
		start(fields, hasHeader) {
			layer = new LayerBuilder(name, fields);
			if (!hasHeader) facts = { header: "none: the first row holds numbers" };
		},
		row(values) {
			for (const [field, value] of values) if (LEADING_ZERO.test(value)) ids.add(field);
			if (first.length < SAMPLE_ROWS) first.push(Object.fromEntries(values));
			layer.add(values.map(([field, value]) => [field, scalar(value)] as const));
		},
	});
	// One ID with a leading zero makes the whole column text, so that IDs never look like amounts.
	for (const field of ids) layer.keepText(field, first);
	return layer.finish(units, undefined, { facts });
}

const isTable = (name: string) => /\.(csv|txt|tsv|dat)$/i.test(name);

/** Every row of a text table, or of each table in a zip archive, with the values as they are written.
 * For a role that needs the rows themselves. `delimitedFormat` only describes a table. Some archives hold tables with
 * different columns: `wanted` is then the name of one, without its ending. */
export function readTableRows(bytes: Uint8Array, take: (row: Record<string, string>) => void, wanted?: string): void {
	const inArchive = () =>
		[...unzip(bytes)].filter(([name]) => isTable(name) && (wanted === undefined || baseName(name) === wanted));
	const tables = isZip(bytes) ? inArchive().map(([, content]) => content) : [bytes];
	if (!tables.length) invalid(wanted === undefined ? "the archive holds no table" : "the archive holds no such table");
	for (const table of tables) eachRow(table, { start: () => {}, row: (values) => take(Object.fromEntries(values)) });
}

/** The same rows together, with the names of their columns. */
export function readPublishedTable(bytes: Uint8Array, wanted?: string) {
	const rows: Record<string, string>[] = [];
	readTableRows(bytes, (row) => rows.push(row), wanted);
	return { header: Object.keys(rows[0]), rows };
}

/** Text tables, alone or several in one zip archive, as agencies publish them. */
export const delimitedFormat = datasetFormat(
	"delimited",
	{ id: "delimited-table", version: "0.1.0" },
	(bytes, units) => {
		if (!isZip(bytes)) return { kind: "table", title: null, layers: [delimitedLayer("table", bytes, units)] };
		const files = [...unzip(bytes)];
		return {
			kind: "table",
			title: null,
			layers: files
				.filter(([name]) => isTable(name))
				.map(([name, content]) => delimitedLayer(baseName(name), content, units)),
			notRead: files.map(([name]) => name).filter((name) => !isTable(name)),
		};
	},
);

// Excel workbooks (ECMA-376). Formulas are never run; the stored result is read.

const DAY = 86_400_000;
const EPOCH = Date.UTC(1899, 11, 30);
const DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

function sharedStrings(xml: Buffer | undefined): string[] {
	const found: string[] = [];
	if (!xml) return found;
	for (const event of xmlEvents(xml)) {
		if (event.type === "open" && event.name === "si") found.push("");
		if (event.type === "close" && event.name === "t") found[found.length - 1] += event.text;
	}
	return found;
}

/** Which cell styles are dates. Excel stores a date as a plain number with such a style. */
function dateStyles(xml: Buffer | undefined): Set<number> {
	const custom = new Set(DATE_FORMATS);
	const styles = new Set<number>();
	let inside = false;
	let index = 0;
	for (const { type, name, attributes } of xml ? xmlEvents(xml) : []) {
		if (
			type === "open" &&
			name === "numFmt" &&
			/[ymdhs]/i.test(attributes.formatCode.replace(/"[^"]*"|\[[^\]]*\]/g, ""))
		)
			custom.add(Number(attributes.numFmtId));
		if (name === "cellXfs") inside = type === "open";
		if (inside && type === "open" && name === "xf" && custom.has(Number(attributes.numFmtId))) styles.add(index);
		if (inside && type === "open" && name === "xf") index++;
	}
	return styles;
}

function column(reference: string): number {
	const letters = /^[A-Z]{1,3}/.exec(reference)?.[0] ?? invalid("a cell has no position");
	return [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

function* sheetRows(xml: Buffer, strings: string[], dates: Set<number>): Generator<Cell[]> {
	let row: Cell[] = [];
	let cell: Record<string, string> = {};
	let value = "";
	for (const { type, name, attributes, text } of xmlEvents(xml)) {
		switch (`${type} ${name}`) {
			case "open row":
				row = [];
				break;
			case "open c":
				[cell, value] = [attributes, ""];
				break;
			case "close v":
			case "close t":
				value += text;
				break;
			case "close c":
				if (value !== "") row[column(cell.r)] = excelValue(cell, value, strings, dates);
				break;
			case "close row":
				yield row;
		}
	}
}

function excelValue(cell: Record<string, string>, value: string, strings: string[], dates: Set<number>): Cell {
	if (cell.t === "s") return strings[Number(value)] ?? invalid("a shared text is missing");
	if (cell.t === "str" || cell.t === "inlineStr" || cell.t === "d") return value;
	if (cell.t === "b") return value === "1";
	if (cell.t === "e") return null;
	const number = Number(value);
	return dates.has(Number(cell.s)) ? new Date(EPOCH + number * DAY) : number;
}

function sheetLayer(name: string, rows: Iterable<Cell[]>, units: readonly SourceUnit[]): DatasetLayer | undefined {
	let names: string[] | undefined;
	let layer: LayerBuilder | undefined;
	for (const row of rows) {
		if (!row.some((value) => value !== null && value !== undefined)) continue;
		if (names) layer?.add(names.map((field, index) => [field, row[index] ?? null] as const));
		else {
			names = Array.from(row, (value) => String(value ?? "").trim());
			if (names.some((field) => !field)) invalid("a sheet needs one header row without gaps");
			layer = new LayerBuilder(name, names);
		}
	}
	return layer?.finish(units);
}

export const xlsxFormat = datasetFormat("xlsx", { id: "xlsx-table", version: "0.1.0" }, (bytes, units) => {
	const files = unzip(bytes);
	const part = (name: string) => files.get(name) ?? invalid("this is not an Excel workbook");
	const targets = new Map<string, string>();
	for (const { type, name, attributes } of xmlEvents(part("xl/_rels/workbook.xml.rels")))
		if (type === "open" && name === "Relationship")
			targets.set(attributes.Id, attributes.Target.replace(/^\/?(xl\/)?/, "xl/"));
	const strings = sharedStrings(files.get("xl/sharedStrings.xml"));
	const dates = dateStyles(files.get("xl/styles.xml"));
	const layers: DatasetLayer[] = [];
	const notRead: string[] = [];
	for (const { type, name, attributes } of xmlEvents(part("xl/workbook.xml"))) {
		if (type !== "open" || name !== "sheet") continue;
		const file = part(targets.get(attributes["r:id"]) ?? "");
		const layer = sheetLayer(attributes.name, sheetRows(file, strings, dates), units);
		if (layer) layers.push(layer);
		else notRead.push(`${attributes.name} (no data rows)`);
	}
	return { kind: "table", title: null, layers, notRead };
});
