/** Published tables: reads one, and keeps the chosen rows and columns without changing a value. */
import { parse } from "csv-parse/sync";
import { z } from "zod";
import { type ImportReader, sourceImportFields, stopImport } from "./source-import.js";
import { exactRefSchema } from "./task-sources.js";

export const DECIMAL = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const column = z.string().min(1).max(128);
export const tableSelectionSchema = z
	.object({
		kind: z.literal("csv-table"),
		/** For a column, the values that a row may have there. A row has to match every column named here. */
		rows: z.record(column, z.array(z.string().max(256)).min(1).max(64)),
		columns: z.array(column).min(1).max(32),
		/** The columns that hold amounts, and their units. Each has to be a number in every kept row. */
		units: z.record(column, z.string().min(1).max(32)),
	})
	.strict();
/** What the private configuration of a table import holds, beside its `selection`. */
export const tableImportFields = {
	...sourceImportFields,
	outputId: exactRefSchema.shape.id,
	outputFile: z.string().min(1).max(4096),
};
export const tableOutput = ({ outputId, outputFile }: { outputId: string; outputFile: string }) => ({
	id: outputId,
	file: outputFile,
});
type TableSelection = z.infer<typeof tableSelectionSchema>;
type Row = Readonly<Record<string, string>>;

const MAX_ROWS = 5000;
const cell = (text: string) => (/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);

/** A CSV table with a header line. Every value stays text, as it was published. */
export function readTextTable(source: Uint8Array | string): { header: string[]; rows: Row[] } {
	const [header = [], ...lines]: string[][] = parse(typeof source === "string" ? source : Buffer.from(source), {
		bom: true,
		skip_empty_lines: true,
	});
	if (new Set(header).size !== header.length) stopImport("invalid_table");
	return { header, rows: lines.map((line) => Object.fromEntries(header.map((name, index) => [name, line[index]]))) };
}

interface TableFiles {
	/** The connector format of the files. */
	format: string;
	read: (bytes: Uint8Array) => { header: string[]; rows: Row[] };
	/** Some agencies publish a row several times. Without this, each copy would count. */
	dropRepeatedRows?: boolean;
}

/** Collects one table from any number of published files that have the same columns. */
export function collectTable(
	{ rows: wanted, columns, units }: TableSelection,
	files: TableFiles = { format: "csv", read: readTextTable },
): ImportReader {
	const amounts = Object.keys(units);
	if (new Set(columns).size !== columns.length || !amounts.every((name) => columns.includes(name)))
		stopImport("configuration");
	const kept: string[][] = [];
	const seen = new Set<string>();

	function take(row: Row): void {
		if (files.dropRepeatedRows) {
			// Compared with every column that was published, so that two different records are never taken for one.
			const whole = JSON.stringify(Object.values(row));
			if (seen.has(whole)) return;
			seen.add(whole);
		}
		if (!Object.entries(wanted).every(([name, values]) => values.includes(row[name]))) return;
		// A blank or a mark such as "W" (withheld) is not zero.
		if (!amounts.every((name) => DECIMAL.test(row[name]))) stopImport("value_not_reported");
		if (kept.push(columns.map((name) => row[name])) > MAX_ROWS) stopImport("too_many_rows");
	}

	const declared = amounts.map((field) => ({ field, unit: units[field], origin: "operator-declared" as const }));
	return {
		format: files.format,
		units: declared,
		declared,
		read(bytes): void {
			const { header, rows } = files.read(bytes);
			if (![...columns, ...Object.keys(wanted)].every((name) => header.includes(name))) stopImport("column_missing");
			for (const row of rows) take(row);
		},
		finish(): string {
			if (!kept.length) stopImport("no_rows");
			return `${[columns, ...kept].map((line) => line.map(cell).join(",")).join("\n")}\n`;
		},
	};
}
