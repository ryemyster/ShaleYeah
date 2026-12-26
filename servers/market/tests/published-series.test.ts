/** Series that a government publishes, next to the operator's own: what they may be used for, and what not. */
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { buildMarketScenario } from "../src/index.js";
import { employeeFixture, who } from "./fixtures/employee.js";

const frozen = JSON.parse(fs.readFileSync(new URL("./fixtures/market-scenario-oracles.json", import.meta.url), "utf8"));
const published = (id: string, basis: string, unit: string, location: string, values: Record<string, number>) => ({
	id,
	commodity: "gas",
	location,
	basis,
	unit,
	frequency: "monthly",
	retrievedAt: "2026-11-13T06:00:00.000Z",
	vintage: null,
	sourceUri: "https://api.eia.gov/v2/natural-gas/cons/heat/data/",
	heatContent: null,
	observations: Object.entries(values).map(([period, value]) => ({ period, value })),
});
const heat = (location = "Appalachia", values: Record<string, number> = { "2026-09": 1050, "2026-10": 1100 }) =>
	published("eia.heat", "heat-content", "BTU/CF", location, values);
/** The frozen gas case by month: the operator's price has no heat content of its own. */
function monthly() {
	const input = structuredClone(frozen.input);
	const [benchmark, realized] = input.series.series;
	Object.assign(input.mandate, {
		frequency: "monthly",
		requiredPeriods: ["2026-09", "2026-10"],
		maxObservationAgeSeconds: 90 * 86400,
		maxConversionAgeSeconds: 90 * 86400,
	});
	const rows = (first: number, second: number) => [
		{ period: "2026-09", value: first },
		{ period: "2026-10", value: second },
	];
	Object.assign(benchmark, { frequency: "monthly", observations: rows(3, 3.5) });
	Object.assign(realized, { frequency: "monthly", heatContent: null, observations: rows(2.94, 3.465) });
	return input;
}
const near = (actual: number | null | undefined, expected: number) =>
	assert.ok(typeof actual === "number" && Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

test("the published heat content converts a price only if the mandate names it, month by month, and the packet says so", () => {
	const input = monthly();
	input.series.series.push(heat());
	assert.ok(buildMarketScenario(input).blockers.includes("conversion_unavailable"), "supplied is not chosen");
	input.mandate.heatContentSeriesId = "eia.heat";
	const { comparison, blockers, limitations } = buildMarketScenario(input);
	assert.deepEqual(blockers, []);
	near(comparison.rows[0].realizedValue, 2.94 / 1.05);
	near(comparison.rows[1].realizedValue, 3.465 / 1.1);
	assert.ok(limitations.some((text) => /average heat content.*Appalachia.*not the operator's own/.test(text)));
});

test("a day is converted with the heat content of its month", () => {
	const input = structuredClone(frozen.input);
	input.series.series[1].heatContent = null;
	input.series.series.push(heat("Appalachia", { "2026-10": 1100 }));
	input.mandate.heatContentSeriesId = "eia.heat";
	input.mandate.maxConversionAgeSeconds = 30 * 86400;
	assert.ok(buildMarketScenario(input).blockers.includes("conversion_unavailable"), "October says nothing on November");
	input.mandate.requiredPeriods = ["2026-10-30"];
	input.mandate.maxObservationAgeSeconds = 30 * 86400;
	for (const series of input.series.series.slice(0, 2)) series.observations = [{ period: "2026-10-30", value: 3.3 }];
	near(buildMarketScenario(input).comparison.rows[0].realizedValue, 3);
});

test("the operator's own heat content comes before the published one", () => {
	const input = structuredClone(frozen.input);
	input.series.series.push(heat());
	input.mandate.heatContentSeriesId = "eia.heat";
	input.mandate.maxConversionAgeSeconds = 90 * 86400;
	const { comparison, limitations } = buildMarketScenario(input);
	near(comparison.rows[0].realizedValue, 2.8);
	assert.ok(!limitations.some((text) => /average heat content/.test(text)));
});

for (const [name, change, blocker] of [
	["of another region", (s) => (s.location = "Permian"), "conversion_unavailable"],
	["without that month", (s) => s.observations.pop(), "conversion_unavailable"],
	["of zero", (s) => (s.observations[0].value = 0), "conversion_unavailable"],
	["in another unit", (s) => (s.unit = "USD/Mcf"), "unit_mismatch"],
	["that is a price", (s) => (s.basis = "regional-average"), "price_basis_mismatch"],
	["by day", (s) => Object.assign(s, { frequency: "daily", observations: [] }), "frequency_mismatch"],
	["fetched after the analysis", (s) => (s.retrievedAt = "2026-11-13T13:00:00.000Z"), "vintage_unavailable"],
	["that was not supplied", (s) => (s.id = "eia.other"), "series_missing"],
] as [string, (series: ReturnType<typeof heat>) => unknown, string][])
	test(`a named heat content ${name} converts nothing`, () => {
		const input = monthly();
		const series = heat();
		change(series);
		input.series.series.push(series);
		input.mandate.heatContentSeriesId = "eia.heat";
		const { blockers, comparison } = buildMarketScenario(input);
		assert.ok(blockers.includes(blocker), blockers.join());
		assert.equal(comparison.meanDifferential, null);
	});

/** Oil, with the average that producers of the state were paid. */
function regional(values: Record<string, number> = { "2026-09": 95.61, "2026-10": 98 }) {
	const input = monthly();
	const { mandate, series, assumptions } = input;
	Object.assign(mandate, { commodity: "oil", targetUnit: "USD/bbl", region: "Weld County" });
	const average = published("eia.colorado", "regional-average", "USD/bbl", "Colorado", values);
	series.series.push(average);
	for (const [index, item] of series.series.entries())
		Object.assign(item, { commodity: "oil", unit: "USD/bbl", location: ["Cushing", "Weld County", "Colorado"][index] });
	for (const scenario of assumptions.scenarios)
		Object.assign(scenario, { commodity: "oil", unit: "USD/bbl", region: "Weld County" });
	const prices = [
		[97.31, 102.07],
		[94, 99],
	];
	for (const [index, pair] of prices.entries())
		for (const [month, value] of pair.entries()) series.series[index].observations[month].value = value;
	mandate.regionalSeriesId = "eia.colorado";
	return { input, average };
}

test("the regional average is compared with the benchmark beside the operator's own price, and never replaces it", () => {
	const { input } = regional();
	input.proposal.evidenceSeriesIds.push("eia.colorado");
	const { comparison, blockers, limitations } = buildMarketScenario(input);
	assert.deepEqual(blockers, []);
	near(comparison.meanDifferential, (-3.31 - 3.07) / 2);
	assert.equal(comparison.regional?.location, "Colorado");
	near(comparison.regional?.rows[0].regionMinusBenchmark, -1.7);
	near(comparison.regional?.meanRegionMinusBenchmark, (-1.7 - 4.07) / 2);
	near(comparison.regional?.rows[0].operatorMinusRegion, 94 - 95.61);
	near(comparison.regional?.meanOperatorMinusRegion, (-1.61 + 1) / 2);
	assert.ok(limitations.some((text) => /average for Colorado.*not the operator's realized price/.test(text)));

	input.series.series.splice(1, 1);
	const without = buildMarketScenario(input);
	assert.ok(without.blockers.includes("series_missing"), "the operator's own price stays required");
	input.mandate.realizedSeriesId = "eia.colorado";
	delete input.mandate.regionalSeriesId;
	input.proposal.evidenceSeriesIds = ["eia.colorado"];
	assert.ok(buildMarketScenario(input).blockers.includes("price_basis_mismatch"));
});

test("a month that is not published yet leaves a gap in the regional average, and blocks nothing", () => {
	const { input } = regional({ "2026-09": 95.61 });
	const { comparison, blockers } = buildMarketScenario(input);
	assert.deepEqual(blockers, []);
	assert.deepEqual(comparison.regional?.missing, ["2026-10"]);
	assert.equal(comparison.regional?.rows[1].value, null);
	assert.equal(comparison.regional?.rows[1].operatorMinusRegion, null);
	assert.equal(comparison.regional?.meanRegionMinusBenchmark, null);
	assert.equal(comparison.regional?.meanOperatorMinusRegion, null);
});

test("a regional average that is no regional average stops the packet", () => {
	const { input, average } = regional();
	average.basis = "spot-benchmark";
	assert.ok(buildMarketScenario(input).blockers.includes("price_basis_mismatch"));
});

test("one series cannot play two parts", () => {
	const { input } = regional();
	input.mandate.regionalSeriesId = input.mandate.realizedSeriesId;
	assert.throws(() => buildMarketScenario(input), { code: "invalid_mandate" });
});

test("a task takes published files next to its three own, and every result cites them", async () => {
	const f = employeeFixture();
	const own = structuredClone(f.input.series.series);
	f.texts.set("series", JSON.stringify({ version: "0.1.0", series: [own[1]] }));
	f.texts.set("published", JSON.stringify({ version: "0.1.0", series: [own[0]] }));
	f.bind();
	const inventory = await f.service.inspect(f.ref(), who);
	assert.deepEqual(
		inventory.series.map(({ id }) => id),
		["operator-appalachia", "henry-hub"],
	);
	const { market, work } = await f.service.draft(f.ref(), f.proposal, "w1", who);
	assert.equal(market.status, "ready-for-review");
	assert.ok(work.kind === "work-product" && work.evidence.some(({ id }) => id === "evidence.published"));
});

for (const [name, change] of [
	["a price that claims to be the operator's own", (series) => (series.basis = "realized")],
	["a forward price", (series) => (series.basis = "forward")],
	["a series that the operator's file already has", (series) => (series.id = "operator-appalachia")],
] as [string, (series: { basis: string; id: string }) => unknown][])
	test(`a published file with ${name} is refused`, async () => {
		const f = employeeFixture();
		const [benchmark] = structuredClone(f.input.series.series);
		change(benchmark);
		f.texts.set("published", JSON.stringify({ version: "0.1.0", series: [benchmark] }));
		f.bind();
		await assert.rejects(f.service.inspect(f.ref(), who), { code: "invalid_content" });
	});
