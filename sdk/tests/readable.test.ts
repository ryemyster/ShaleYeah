import assert from "node:assert/strict";
import { test } from "node:test";
import { readableAmount, readablePercent } from "../src/readable.js";

test("an amount has groups of three digits, and cents only if it is small", () => {
	const shown = [1778088, -546221.05, 99.999, 0.126, -0.001, 0].map(readableAmount);
	assert.deepEqual(shown, ["1,778,088", "-546,221", "100", "0.13", "0", "0"]);
});

test("a fraction is given in percent, with three digits", () => {
	assert.deepEqual([0.15, 1 / 3, 2.26496, 0.00012345, 0].map(readablePercent), [
		"15%",
		"33.3%",
		"226%",
		"0.0123%",
		"0%",
	]);
});
