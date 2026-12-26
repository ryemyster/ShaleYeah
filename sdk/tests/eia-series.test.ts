import assert from "node:assert/strict";
import { test } from "node:test";
import { collectEiaSeries } from "../src/index.js";

const answer = (data: object[]) =>
	Buffer.from(JSON.stringify({ response: { total: String(data.length), frequency: "monthly", data } }));
const row = (series: string, period: string, value: string | null, units: string) => ({ series, period, value, units });
const oil = { name: "RWTC", reportedUnit: "$/BBL" };
const heat = { name: "NGA_EPG0_VGTH_SCO_BTUCF", reportedUnit: "BTU/CF" };
const collect = (series = [oil, heat]) => collectEiaSeries({ series, frequency: "monthly", maxObservationAgeDays: 90 });
const asOf = "2026-10-10T00:00:00Z";
const now = new Date("2026-10-19T12:00:00Z");

// What stops a reading is tested where an import uses it: servers/econobot/tests/eia-prices.test.ts.
test("each series keeps its own unit, its order in time and the digits that EIA wrote", () => {
	const series = collect();
	series.read(answer([row(oil.name, "2026-09", "97.310", "$/BBL"), row(heat.name, "2026-08", "1086", "BTU/CF")]), asOf);
	series.read(answer([row(oil.name, "2026-08", "83.9", "$/BBL")]), asOf);
	const kept = [...series.finish(now)].map(([name, values]) => [name, values.map((v) => [v.period, v.value])]);
	assert.deepEqual(kept, [
		[
			oil.name,
			[
				["2026-08", "83.9"],
				["2026-09", "97.310"],
			],
		],
		[heat.name, [["2026-08", "1086"]]],
	]);
});

test("the unit of another chosen series is still the wrong unit", () => {
	assert.throws(() => collect().read(answer([row(heat.name, "2026-08", "1086", "$/BBL")]), asOf), {
		code: "unit_mismatch",
	});
});
