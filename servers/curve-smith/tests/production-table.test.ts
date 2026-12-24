import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { collectProduction, parseLayout } from "../src/production-table.js";

const layout = (name: string) =>
	parseLayout(JSON.parse(readFileSync(new URL(`../examples/layouts/${name}.json`, import.meta.url), "utf8")));
const colorado = layout("us-co-ecmc-monthly");
const gulf = layout("us-gulf-bsee-ogor-a");
const wellRef = { id: "well.1", revision: "completion-r1" };
const key = { ApiCountyCode: "001", ApiSequenceNumber: "05242", ApiSidetrack: "00", FormationCode: "DSND" };
const row = (changes: Record<string, string> = {}) => ({
	...key,
	ReportYear: "2024",
	ReportMonth: "11",
	DaysProduced: "23",
	OilProduced: "51",
	GasProduced: "NULL",
	AcceptedDate: "01/14/2025 00:00:00",
	...changes,
});
function collected(rows: Record<string, string>[], product: "oil" | "gas" = "oil") {
	const table = collectProduction(colorado, product, [{ wellRef, key }]);
	for (const item of rows) table.take(item);
	return table.finish()[0];
}

test("a Colorado row becomes one month of one well completion", () => {
	const other = row({ FormationCode: "JSND", OilProduced: "999" });
	const well = collected([row({ ReportMonth: "12", OilProduced: "67", DaysProduced: "31" }), row(), other]);
	assert.deepEqual(well.periods, [
		{ month: "2024-11", volume: 51, daysProduced: 23 },
		{ month: "2024-12", volume: 67, daysProduced: 31 },
	]);
	assert.deepEqual(collected([row()], "gas").periods, [{ month: "2024-11", volume: null, daysProduced: 23 }]);
});

test("a Gulf row has numbered columns, padded numbers and one date column", () => {
	const table = collectProduction(gulf, "gas", [
		{ wellRef, key: { column_9: "177190022500", column_2: "E002", column_16: "Q04" } },
	]);
	const values = ["00016", "E002", "202401", "31", "G", "000000120", "000004500", "000000000", "177190022500"];
	values.push("08", "WD 31", "03151", "COX", "WD030", "000000000", "Q04", "19720331", "", "");
	table.take(Object.fromEntries(values.map((value, index) => [`column_${index + 1}`, value])));
	assert.deepEqual(table.finish()[0].periods, [{ month: "2024-01", volume: 4500, daysProduced: 31 }]);
});

test("a month in two yearly files counts once, and a report accepted later replaces the earlier one", () => {
	const same = collected([row({ OilProduced: "51", AcceptedDate: "2025-01-14 00:00:00.000" }), row()]);
	assert.deepEqual([same.periods.length, same.superseded], [1, []]);
	const corrected = row({ OilProduced: "48", AcceptedDate: "2025-03-02 00:00:00.000" });
	for (const rows of [
		[row(), corrected],
		[corrected, row()],
	]) {
		const well = collected(rows);
		assert.deepEqual(well.periods, [{ month: "2024-11", volume: 48, daysProduced: 23 }]);
		assert.deepEqual(well.superseded, [{ month: "2024-11", volume: 51, daysProduced: 23 }]);
	}
});

for (const [name, rows, code] of [
	["two different reports of one date", [row(), row({ OilProduced: "50" })], "conflicting_periods"],
	["a volume that is not a number", [row({ OilProduced: "about 50" })], "layout_mismatch"],
	["a negative volume", [row({ OilProduced: "-5" })], "layout_mismatch"],
	["a month that does not exist", [row({ ReportMonth: "13" })], "layout_mismatch"],
	["a date in another notation", [row({ AcceptedDate: "14 Jan 2025" })], "layout_mismatch"],
	["a file without the expected columns", [{ API: "1", Oil: "2" }], "layout_mismatch"],
	["a well that no file mentions", [row({ ApiSequenceNumber: "99999" })], "well_not_found"],
] as const)
	test(`${name} is refused`, () => {
		assert.throws(() => collected(rows as Record<string, string>[]), { code });
	});

test("lease totals and an incomplete well key never become a well's history", () => {
	assert.throws(() => collectProduction({ ...colorado, grain: "lease" }, "oil", [{ wellRef, key }]), {
		code: "unsupported_capability",
	});
	const { FormationCode: _formation, ...incomplete } = key;
	assert.throws(() => collectProduction(colorado, "oil", [{ wellRef, key: incomplete }]), {
		code: "well_key_mismatch",
	});
	const twice = [
		{ wellRef, key },
		{ wellRef: { ...wellRef, id: "well.2" }, key },
	];
	assert.throws(() => collectProduction(colorado, "oil", twice), { code: "well_key_mismatch" });
});
