import assert from "node:assert/strict";
import { test } from "node:test";
import { type PeriodHistory, ratesFromPeriods } from "../src/period-history.js";

const basis = {
	method: "volume-per-producing-day",
	position: "middle-of-month",
	minimumDaysProduced: 10,
	maximumExcludedMonths: 3,
} as const;
type Period = PeriodHistory["wells"][number]["periods"][number];
const month = (name: string, volume: number | null, daysProduced: number | null): Period => ({
	month: name,
	volume,
	daysProduced,
});
function history(...periods: Period[]): PeriodHistory {
	return {
		version: "0.2.0",
		observationKind: "period-volume",
		formation: "Fixture",
		product: "oil",
		rateUnit: "bbl/day",
		volumeUnit: "bbl",
		timeBasis: { unit: "day", daysPerUnit: 1 },
		timeConvention: "calendar-elapsed",
		sourceGrain: "well",
		derivedFrom: [
			{
				source: { id: "source.1", revision: "r1", uri: "urn:test:1", asOf: "2024-06-01T00:00:00Z" },
				sha256: "a".repeat(64),
				layout: { id: "fixture", revision: "r1" },
			},
		],
		wells: [{ wellRef: { id: "well.1", revision: "r1" }, evidenceKind: "observed", periods, superseded: [] }],
	};
}
const convert = (...periods: Period[]) => ratesFromPeriods(history(...periods), basis);

test("a rate is the volume per producing day, placed in the middle of its month", () => {
	const { history: rates, periods } = convert(month("2024-01", 3100, 31), month("2024-02", 1450, 14.5 * 2));
	const [well] = rates.wells;
	assert.equal(rates.observationKind, "instantaneous-rate");
	assert.deepEqual(
		well.observations.map(({ rate, observedAt }) => [rate, observedAt]),
		[
			[100, "2024-01-16T12:00:00.000Z"],
			[50, "2024-02-15T12:00:00.000Z"],
		],
	);
	assert.deepEqual(
		well.observations.map(({ elapsedTime }) => elapsedTime),
		[0, 30],
	);
	assert.deepEqual(periods, [
		{ wellRef: well.wellRef, firstMonth: "2024-01", lastMonth: "2024-02", monthsUsed: 2, excluded: [] },
	]);
});

test("a month that cannot give a rate is listed with its reason, and never filled in", () => {
	const { history: rates, periods } = ratesFromPeriods(
		history(
			month("2023-11", 0, 0),
			month("2023-12", null, 0),
			month("2024-01", 3100, 31),
			month("2024-02", 0, 0),
			month("2024-03", 40, 4),
			month("2024-05", 0, 31),
			month("2024-06", 60, null),
			month("2024-07", 310, 31),
		),
		{ ...basis, maximumExcludedMonths: 5 },
	);
	assert.deepEqual(periods[0].excluded, [
		{ month: "2024-02", reason: "shut_in" },
		{ month: "2024-03", reason: "too_few_producing_days" },
		{ month: "2024-04", reason: "not_reported" },
		{ month: "2024-05", reason: "no_volume" },
		{ month: "2024-06", reason: "days_not_reported" },
	]);
	assert.equal(periods[0].firstMonth, "2024-01", "months before the first production are not a shut-in");
	assert.deepEqual(
		rates.wells[0].observations.map(({ rate }) => rate),
		[100, 10],
	);
});

test("more excluded months than the engineer allows block the history", () => {
	const shutIn = ["02", "03", "04", "05"].map((name) => month(`2024-${name}`, 0, 0));
	assert.throws(() => convert(month("2024-01", 3100, 31), ...shutIn, month("2024-06", 300, 30)), {
		code: "too_many_excluded_months",
	});
});

for (const [name, periods, code] of [
	["more producing days than the month has", [month("2024-02", 100, 30)], "period_mismatch"],
	["a volume without a producing day", [month("2024-01", 100, 0)], "period_mismatch"],
	["a month twice", [month("2024-01", 100, 31), month("2024-01", 100, 31)], "period_mismatch"],
	["months out of order", [month("2024-02", 100, 28), month("2024-01", 100, 31)], "period_mismatch"],
	["a well that never produced", [month("2024-01", 0, 0)], "no_production"],
] as const)
	test(`${name} is refused`, () => {
		assert.throws(() => convert(...periods), { code });
	});
