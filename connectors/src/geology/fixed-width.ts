import type { SourceFormatProfile } from "../plugins.js";
import { datasetFormat, decodeAgencyText, invalid, LayerBuilder, scalar } from "./dataset.js";
import { baseName, isTable, isZip, unzip } from "./zip.js";

/** Where each column stands in a line: its first character, counted from 1 as agencies publish it, and its length. */
export type FixedColumns = Readonly<Record<string, readonly [start: number, length: number]>>;
type Row = Record<string, string>;

/** Some agencies publish tables without separators and without column names. The layout is on a web page, so the role
 * that reads such a table brings it along. A line that ends inside or before a column is refused, and never read as a
 * blank. Only the last column may be shorter, because the blanks at the end of a line are often dropped. */
export function fixedWidthTable(columns: FixedColumns) {
	const names = Object.keys(columns);
	const lastStart = Math.max(...Object.values(columns).map(([start]) => start));
	const rowsOf = (bytes: Uint8Array): Row[] => {
		const lines = decodeAgencyText(bytes)
			.split(/\r?\n/)
			.filter((line) => line.trim());
		if (!lines.length) invalid("the table needs data");
		return lines.map((line) => {
			if (line.length < lastStart) invalid("a line is shorter than the declared columns");
			return Object.fromEntries(
				Object.entries(columns).map(([name, [start, length]]) => [
					name,
					line.slice(start - 1, start - 1 + length).trim(),
				]),
			);
		});
	};
	const tablesOf = (bytes: Uint8Array): [name: string, content: Uint8Array][] =>
		isZip(bytes) ? [...unzip(bytes)].filter(([name]) => isTable(name)) : [["table", bytes]];
	const format: SourceFormatProfile = datasetFormat(
		"delimited",
		{ id: "fixed-width-table", version: "0.1.0" },
		(bytes, units) => ({
			kind: "table",
			title: null,
			layers: tablesOf(bytes).map(([name, content]) => {
				const layer = new LayerBuilder(baseName(name), names);
				for (const row of rowsOf(content)) layer.add(names.map((column) => [column, scalar(row[column])] as const));
				return layer.finish(units);
			}),
		}),
	);
	/** Every row with its values as text, as `readPublishedTable` does for a table with separators. */
	const read = (bytes: Uint8Array, wanted?: string) => {
		const tables = tablesOf(bytes).filter(([name]) => wanted === undefined || baseName(name) === wanted);
		if (!tables.length) invalid("the archive holds no such table");
		return { header: names, rows: tables.flatMap(([, content]) => rowsOf(content)) };
	};
	return { format, read };
}
