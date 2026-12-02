import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import * as decision from "../src/index.js";

test("source-count confidence and NPV bid multipliers are retired from the public Decision path", () => {
	for (const name of ["countDomainsPresent", "calculateRecommendedBid"])
		assert.equal(name in decision, false, `Unsupported heuristic export remains: ${name}`);
	const authored = new URL("../src/index.ts", import.meta.url);
	const installed = new URL("../src/index.js", import.meta.url);
	const source = fs.readFileSync(fs.existsSync(authored) ? authored : installed, "utf8");
	assert.doesNotMatch(source, /callLLM|synthesizeInvestment|outputPath|executeLoop/);
});
