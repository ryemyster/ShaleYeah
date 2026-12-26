import assert from "node:assert/strict";
import { test } from "node:test";
import { collectTable, readTextTable, tableSelectionSchema } from "../src/published-table.js";

/** Rows in the layout of ONRR's federal sales. The amounts are synthetic. */
const SALES = `Calendar Year,State/Offshore Region,Commodity,Sales Volume,Sales Value,Notes
2023,Colorado,Oil,1000,75000.50,"late, corrected"
2023,Colorado,Gas,5000,12500,
2023,Wyoming,Oil,2000,150000,
2024,Colorado,Oil,-3.5,-262.5,adjustment
`;
const selection = {
	kind: "csv-table",
	rows: { "State/Offshore Region": ["Colorado"], Commodity: ["Oil"] },
	columns: ["Calendar Year", "Sales Volume", "Sales Value", "Notes"],
	units: { "Sales Volume": "bbl", "Sales Value": "USD" },
};
function table(texts: string[], change: object = {}) {
	const collected = collectTable(tableSelectionSchema.parse({ ...selection, ...change }));
	for (const text of texts) collected.read(Buffer.from(text), "2026-10-10T00:00:00Z");
	return collected.finish();
}

test("only the chosen rows and columns are kept, with every value as it was published", () => {
	assert.equal(
		table([SALES]),
		'Calendar Year,Sales Volume,Sales Value,Notes\n2023,1000,75000.50,"late, corrected"\n2024,-3.5,-262.5,adjustment\n',
	);
});

test("a byte order mark is not part of the first column's name", () => {
	assert.equal(table([`\uFEFF${SALES}`]), table([SALES]));
});

test("a row that an agency published twice counts once, and only if every column is the same", () => {
	const twice = `${SALES}2023,Colorado,Oil,1000,75000.50,"late, corrected"\n2023,Colorado,Oil,1000,75000.50,other\n`;
	const files = { format: "delimited", read: (bytes: Uint8Array) => readTextTable(bytes), dropRepeatedRows: true };
	const collected = collectTable(tableSelectionSchema.parse(selection), files);
	assert.equal(collected.format, "delimited");
	collected.read(Buffer.from(twice), "2026-10-10T00:00:00Z");
	assert.equal(collected.finish().split("\n").length, 5);
	assert.equal(table([twice]).split("\n").length, 6);
});

for (const [name, texts, code, change] of [
	["a withheld amount", [SALES.replace("75000.50", "W")], "value_not_reported"],
	["an empty amount", [SALES.replace("75000.50", "")], "value_not_reported"],
	["a renamed column", [SALES.replace("Sales Value", "Value")], "column_missing"],
	["a column that rows are chosen by, but that is gone", [SALES.replace("Commodity", "Product")], "column_missing"],
	["two columns with one name", [SALES.replace("Notes", "Commodity")], "invalid_table"],
	["a choice that nothing matches", [SALES], "no_rows", { rows: { Commodity: ["Helium"] } }],
	["a unit for a column that is not kept", [], "configuration", { columns: ["Calendar Year"] }],
	[
		"more rows than a reviewer can use",
		[`a\n${"1\n".repeat(5001)}`],
		"too_many_rows",
		{ rows: {}, columns: ["a"], units: {} },
	],
] as [string, string[], string, object?][])
	test(`${name} is refused with a reason`, () => {
		assert.throws(() => table(texts, change), { code });
	});
