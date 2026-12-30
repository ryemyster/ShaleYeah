import assert from "node:assert/strict";
import { test } from "node:test";
import { unsupportedNumbers } from "../src/written-numbers.js";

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
