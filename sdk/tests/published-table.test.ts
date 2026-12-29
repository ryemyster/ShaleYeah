import assert from "node:assert/strict";
import { test } from "node:test";
import { collectTable, describePublicRecords, readTextTable, tableSelectionSchema } from "../src/published-table.js";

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

test("a role that checks data keeps a row whose amount is withheld, exactly as it was published", () => {
	const files = { format: "csv", read: (bytes: Uint8Array) => readTextTable(bytes), keepUnreported: true };
	const collected = collectTable(tableSelectionSchema.parse(selection), files);
	collected.read(Buffer.from(SALES.replace("75000.50", "W")), "2026-10-10T00:00:00Z");
	assert.match(collected.finish(), /^2023,1000,W,/m);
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

test("the reader is told which table of an archive is meant", () => {
	const asked: (string | undefined)[] = [];
	const read = (bytes: Uint8Array, name?: string) => {
		asked.push(name);
		return readTextTable(bytes);
	};
	for (const change of [{ table: "sales" }, {}])
		collectTable(tableSelectionSchema.parse({ ...selection, ...change }), { format: "delimited", read }).read(
			Buffer.from(SALES),
			"2026-10-10T00:00:00Z",
		);
	assert.deepEqual(asked, ["sales", undefined]);
});

test("public records are described as published, and a long table says that it is not shown in full", () => {
	const described = (rows: number) => {
		const text = ["WELL,DEPTH", ...Array.from({ length: rows }, (_, index) => `W${index},*****`)].join("\n");
		const source = {
			artifact: { id: "evidence.wells", revision: "r1" },
			evidence: { asOf: "2026-01-01T00:00:00Z" },
			jurisdiction: "US",
			units: [{ field: "DEPTH", unit: "ft", origin: "operator-declared" }],
		};
		return describePublicRecords({ source, text } as unknown as Parameters<typeof describePublicRecords>[0]);
	};
	const short = described(1);
	assert.deepEqual(
		[short.columns, short.rows, short.complete],
		[["WELL", "DEPTH"], [{ WELL: "W0", DEPTH: "*****" }], true],
	);
	assert.deepEqual(short.units, [{ field: "DEPTH", unit: "ft" }]);
	const long = described(51);
	assert.deepEqual([long.rowCount, long.rows.length, long.complete], [51, 50, false]);
});
