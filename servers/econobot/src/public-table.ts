/** Keeps the chosen rows and columns of a published CSV table, without changing a value. */
import { parse } from "csv-parse/sync";
import { z } from "zod";
import { DECIMAL, deny } from "./import-error.js";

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
type TableSelection = z.infer<typeof tableSelectionSchema>;

const MAX_ROWS = 5000;
const cell = (text: string) => (/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);

export function collectTable({ rows: wanted, columns, units }: TableSelection) {
	const amounts = Object.keys(units);
	if (new Set(columns).size !== columns.length || !amounts.every((name) => columns.includes(name)))
		deny("configuration");
	const kept: string[][] = [];

	function take(row: Record<string, string>): void {
		if (!Object.entries(wanted).every(([name, values]) => values.includes(row[name]))) return;
		// A blank or a mark such as "W" (withheld) is not zero.
		if (!amounts.every((name) => DECIMAL.test(row[name]))) deny("value_not_reported");
		if (kept.push(columns.map((name) => row[name])) > MAX_ROWS) deny("too_many_rows");
	}

	return {
		units: amounts.map((field) => ({ field, unit: units[field], origin: "operator-declared" as const })),
		read(bytes: Uint8Array): void {
			const [header = [], ...lines]: string[][] = parse(Buffer.from(bytes), { bom: true, skip_empty_lines: true });
			const known = new Set(header);
			if (known.size !== header.length) deny("invalid_table");
			if (![...columns, ...Object.keys(wanted)].every((name) => known.has(name))) deny("column_missing");
			for (const line of lines) take(Object.fromEntries(header.map((name, index) => [name, line[index]])));
		},
		finish(): string {
			if (!kept.length) deny("no_rows");
			return `${[columns, ...kept].map((line) => line.map(cell).join(",")).join("\n")}\n`;
		},
	};
}
