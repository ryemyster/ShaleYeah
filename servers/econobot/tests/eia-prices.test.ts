import assert from "node:assert/strict";
import { test } from "node:test";
import { collectPrices, type PriceSelection, priceSelectionSchema } from "../src/eia-prices.js";
import { answer, row, selection } from "./fixtures/eia.js";

const now = new Date("2026-10-19T12:00:00Z");
const asOf = "2026-10-10T00:00:00Z";
function table(answers: string[], change: Partial<PriceSelection> = {}, at = now) {
	const prices = collectPrices(priceSelectionSchema.parse({ ...selection, ...change }));
	for (const text of answers) prices.read(Buffer.from(text), asOf);
	return prices.table(at).trimEnd().split("\n").slice(1);
}

test("prices keep the digits that EIA wrote, in the order of time, whatever order they came in", () => {
	assert.deepEqual(table([answer([row("2026-09", "97.31"), row("2026-07", "52"), row("2026-08", "88.40")])]), [
		"2026-07,RWTC,52,USD,bbl,monthly",
		"2026-08,RWTC,88.40,USD,bbl,monthly",
		"2026-09,RWTC,97.31,USD,bbl,monthly",
	]);
});

test("a price below zero is real, and holidays are not missing days", () => {
	const daily = answer([row("2020-04-17", "18.31"), row("2020-04-20", "-36.98")], { frequency: "daily" });
	const chosen = { frequency: "daily", maxObservationAgeDays: 7 } as const;
	assert.deepEqual(table([daily], chosen, new Date("2020-04-22T00:00:00Z")), [
		"2020-04-17,RWTC,18.31,USD,bbl,daily",
		"2020-04-20,RWTC,-36.98,USD,bbl,daily",
	]);
});

test("several answers and several series become one table", () => {
	const answers = [
		answer([row("2026-08", "88"), row("2026-08", "91", "RBRTE")]),
		answer([row("2026-09", "97"), row("2026-09", "99", "RBRTE")]),
	];
	assert.deepEqual(
		table(answers, { series: ["RBRTE", "RWTC"] }).map((line) => line.split(",").slice(0, 3)),
		[
			["2026-08", "RBRTE", "91"],
			["2026-09", "RBRTE", "99"],
			["2026-08", "RWTC", "88"],
			["2026-09", "RWTC", "97"],
		],
	);
});

test("years follow each other too", () => {
	const annual = (years: string[]) => [
		answer(
			years.map((year) => row(year, "60")),
			{ frequency: "annual" },
		),
	];
	const chosen = { frequency: "annual", maxObservationAgeDays: 400 } as const;
	assert.equal(table(annual(["2024", "2025"]), chosen).length, 2);
	assert.throws(() => table(annual(["2023", "2025"]), chosen), { code: "period_missing" });
});

for (const [name, answers, code, change] of [
	["a missing month", [answer([row("2026-07", "1"), row("2026-09", "2")])], "period_missing"],
	["a price that EIA did not report", [answer([row("2026-09", null)])], "price_not_reported"],
	["a price withheld with a letter", [answer([row("2026-09", "W")])], "price_not_reported"],
	["a month that had not ended when the file was made", [answer([row("2026-10", "99")])], "period_not_ended"],
	["old prices", [answer([row("2026-06", "80")])], "stale_prices"],
	["the same month twice", [answer([row("2026-09", "1")]), answer([row("2026-09", "1")])], "duplicate_period"],
	["another unit", [answer([row("2026-09", "3", "RWTC", "$/MMBTU")])], "unit_mismatch"],
	["a series that was not chosen", [answer([row("2026-09", "3", "RBRTE")])], "unknown_series"],
	["a chosen series without prices", [answer([row("2026-09", "3")])], "series_missing", { series: ["RWTC", "RBRTE"] }],
	["another frequency", [answer([row("2026", "3")], { frequency: "annual" })], "frequency_mismatch"],
	["an answer that was cut off", [answer([row("2026-09", "3")], { total: "491" })], "incomplete_response"],
	["a month that does not exist", [answer([row("2026-13", "3")])], "invalid_prices"],
	["a day where a month belongs", [answer([row("2026-09-01", "3")])], "invalid_prices"],
	["an error page", [JSON.stringify({ error: "No sort direction", code: 400 })], "invalid_prices"],
	["the same series chosen twice", [], "configuration", { series: ["RWTC", "RWTC"] }],
] as [string, string[], string, Partial<PriceSelection>?][])
	test(`${name} is refused with a reason, and nothing is filled in`, () => {
		assert.throws(() => table(answers, change), { code });
	});
