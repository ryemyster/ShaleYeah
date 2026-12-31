import assert from "node:assert/strict";
import { test } from "node:test";
import { unmeasuredNumbers, unsupportedNumbers } from "../src/written-numbers.js";

const RESULT = JSON.stringify({
	observed: 24010,
	reference: 24100,
	difference: 90,
	tolerance: -25,
	on: "2026-12-28T00:00:00Z",
});

test("a number counts as supported only if it stands in what is known", () => {
	assert.deepEqual(unsupportedNumbers("90 ft apart, which is 36 ft too much, and 36 again", RESULT), ["36"]);
	assert.deepEqual(unsupportedNumbers("No number at all", RESULT), []);
	assert.deepEqual(unsupportedNumbers("On 2026-12-28", RESULT), []);
	assert.deepEqual(unsupportedNumbers("On 2026-12-29", RESULT), ["2026-12-29"]);
});

test("a thousands separator changes no value, and a sign, a decimal or a part of a number does", () => {
	assert.deepEqual(unsupportedNumbers("24,010 ft against 24,100 ft", RESULT), []);
	assert.deepEqual(unsupportedNumbers("A tolerance of 25 ft, and 24010.5 or 2401", RESULT), ["25", "24010.5", "2401"]);
	assert.deepEqual(unsupportedNumbers("1,2 and 3", "1, 2, 3"), ["1,2"]);
});

test("a measured value may be rounded or given in percent, and any other number is named as it was written", () => {
	const measured = JSON.stringify({ completeness: 80 / 84, min: 0.117, stop: 7110, well: "RED MESA 14-2", step: 0.5 });
	for (const fine of [
		"95.2% of the samples",
		"95% complete, or 0.95",
		"0.12 at least",
		"7,110 ft in Red Mesa 14-2",
		"every 0.5 ft",
	])
		assert.deepEqual(unmeasuredNumbers(fine, measured), [], fine);
	assert.deepEqual(unmeasuredNumbers("85% of 7110 ft, from 71,000 ft on 2026-12-05", measured), [
		"85",
		"71000",
		"2026-12-05",
	]);
	assert.deepEqual(unmeasuredNumbers("0.118 and 95.3%", measured), ["0.118", "95.3"]);
	assert.deepEqual(unmeasuredNumbers("3 or 0.1", "3.4 and 0.117"), ["3", "0.1"]);
});
