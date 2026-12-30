import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { createCurveSmithTemplate } from "../src/index.js";
import { forecastFixture, ref, who } from "./fixtures/forecast.js";

const published = JSON.parse(
	fs.readFileSync(new URL("./fixtures/colorado-wells.json", import.meta.url), "utf8"),
).history;

/** The tools as the employee calls them, on three published wells. Two of them have no oil left by the first forecast. */
function threeWells() {
	const f = forecastFixture();
	f.publish(published);
	f.options.maxObservationAgeSeconds = 315_360_000;
	const service = new (f.service.constructor as typeof import("../src/forecast-service.js").ProductionForecastService)(
		f.options,
	);
	const { tools } = createCurveSmithTemplate({ service, localPrincipal: who });
	const run = async (name: string, args: object) => {
		const tool = tools.find((item) => item.name === name);
		assert.ok(tool, name);
		return tool.handler(tool.inputSchema.parse({ taskRef: ref, ...args }));
	};
	return { service, run };
}
const both = { forecastIds: ["steady-b0", "flattening-b1"] };

test("what is still to come is one number for all wells, and is not the average of one well", async () => {
	const { service, run } = threeWells();
	const [first, second] = (await run("compare_forecasts", both)).analysis.forecasts;
	assert.deepEqual([first.stillToCome.allWellsTogether, second.stillToCome.allWellsTogether], [262, 193_903]);
	assert.deepEqual(
		[first.sinceFirstMeasurement.averagePerWell, second.sinceFirstMeasurement.averagePerWell],
		[110_655, 199_146],
	);
	assert.match(first.sinceFirstMeasurement.meaning, /average of one well.*no total/);
	const exact = (await service.compare(ref, both.forecastIds, who)).forecasts[1].remaining;
	const sum = exact.reduce((total, { cumulativeProduction }) => total + cumulativeProduction.value!, 0);
	assert.equal(second.stillToCome.allWellsTogether, Math.round(sum));
	const [well] = first.stillToCome.wells;
	// The well still produced after its curve had ended.
	const { volume, lastMeasured, curveEnds } = well;
	assert.deepEqual(
		[volume, lastMeasured, curveEnds],
		[0, "after 32.99 months", "after 29.03 months, at the economic limit"],
	);
});

test("the decline has its name, and says that nobody found b in the data", async () => {
	const { run } = threeWells();
	const { forecasts } = (await run("read_forecast_inputs", {})).analysis;
	const compared = (await run("compare_forecasts", both)).analysis.forecasts;
	for (const list of [forecasts, compared])
		assert.deepEqual(
			list.map(({ bFactor, decline }: { bFactor: number; decline: string }) => [bFactor, decline]),
			[
				[0, "exponential"],
				[1, "harmonic"],
			],
		);
	assert.match(compared[0].bComesFrom, /engineer/);
});

test("the comparison brings its differences, and says which forecast is closer to the held-out rates", async () => {
	const { run } = threeWells();
	const { differences, closestToTheHeldOutRates } = (await run("compare_forecasts", both)).analysis;
	assert.equal(differences.length, 1);
	const [{ first, other, otherMinusFirst }] = differences;
	assert.deepEqual([first, other], ["steady-b0", "flattening-b1"]);
	const { stillToComeFromAllWells, stillToCome, averagePerWellSinceFirstMeasurement, curve } = otherMinusFirst;
	assert.deepEqual(
		stillToCome.map(({ volume }: { volume: number }) => volume),
		[59_267, 63_688, 70_685],
	);
	assert.deepEqual([stillToComeFromAllWells, averagePerWellSinceFirstMeasurement], [193_641, 88_491]);
	assert.deepEqual(curve[1], { time: 12, rate: 26.8, volume: -5267 });
	// As a list, "wells: 0" was read as an error of 0%, and the worse forecast became the better one.
	assert.equal(closestToTheHeldOutRates, "flattening-b1 in 3 of 3 wells");
	const alone = (await run("compare_forecasts", { forecastIds: ["steady-b0"] })).analysis;
	assert.deepEqual(alone.differences, []);
});

test("the errors stand beside their limits, and an unavailable value keeps its reason", async () => {
	const { run } = threeWells();
	const [{ errors }] = (await run("compare_forecasts", both)).analysis.forecasts;
	// 0.027 was read as 27%, and the worse forecast became the better one.
	assert.deepEqual(errors.limits, { trainingPercent: 10, heldOutPercent: 10, trainedOn: 12, heldOutCount: 3 });
	const [well] = errors.wells;
	assert.deepEqual([well.trainingPercent, well.heldOutPercent, well.trainedOn, well.heldOutCount], [4.75, 6.67, 21, 7]);
	const f = forecastFixture();
	f.assumptions.forecasts[0].fitUntil = 4;
	f.texts.set("assumptions", JSON.stringify(f.assumptions));
	f.bind();
	const { tools } = createCurveSmithTemplate({ service: f.service, localPrincipal: who });
	const tool = tools.find(({ name }) => name === "calculate_forecast")!;
	const result = await tool.handler({ taskRef: ref, forecastRef: { id: "base", revision: "r1" } });
	const { calculation } = result.analysis;
	assert.deepEqual(calculation.errors.wells[0].heldOutPercent, { unavailable: "no_holdout_history" });
	assert.equal(calculation.errors.wells[0].check, "failed");
});

test("the inputs say where the rates come from, what limits them, and that the results stand elsewhere", async () => {
	const { run } = threeWells();
	const { analysis } = await run("read_forecast_inputs", {});
	assert.equal(analysis.history.rates, "monthly volumes per producing day");
	assert.ok(!("observationKind" in analysis.history));
	assert.ok(analysis.basis.limitations.includes("The reports do not say why a well was shut in"));
	assert.match(analysis.howToGetTheirResults, /compare_forecasts.*at once/);
	// "unreviewed" was read as "not calculated yet", in inputs that nobody reviews.
	assert.ok(!("reviewStatus" in analysis));
});

test("an ID or a revision that nobody declared is answered with the declared ones", async () => {
	const { run } = threeWells();
	const calls: [string, object, string][] = [
		["compare_forecasts", { forecastIds: ["forecast.b0", "forecast.b1"] }, "unknown_forecast"],
		["compare_forecasts", { forecastIds: ["F-002", "F-003"] }, "unknown_forecast"],
		["calculate_forecast", { forecastRef: { id: "forecast.b0", revision: "r1" } }, "unknown_forecast"],
		["calculate_forecast", { forecastRef: { id: "steady-b0", revision: "b1" } }, "revision_mismatch"],
	];
	for (const [name, args, code] of calls) {
		const refused = await run(name, args);
		assert.deepEqual([refused.success, refused.blocker.code], [false, code]);
		assert.match(
			refused.error,
			/^This task has 2 declared forecasts.*: steady-b0 \(revision r1\), flattening-b1 \(revision r1\)\. The (ID|revision) /,
		);
	}
	const taskRef = { id: "task.reservoir", revision: "r2" };
	const refused = await run("draft_forecast", { ...both, revision: "r2", taskRef });
	assert.match(refused.error, /^This task has the revision r1/);
});
