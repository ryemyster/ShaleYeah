import assert from "node:assert/strict";
import { test } from "node:test";
import { extractMarketInsights, synthesizeResearchWithLLM } from "../src/tools/market-research.js";

test("empty collection has no invented source, finding or numerical confidence", () => {
	const result = extractMarketInsights([], "Permian production");
	assert.deepEqual(result.sources, []);
	assert.deepEqual(result.findings, []);
	assert.equal(result.confidence, null);
});

test("keyword mentions and source count do not establish a market finding or confidence", () => {
	const text = "This fixture mentions rig count and production without reporting an observation. ".repeat(6);
	const result = extractMarketInsights(
		[
			{ url: "https://example.org/source-a", text, status: 200 },
			{ url: "https://example.org/source-b", text, status: 200 },
		],
		"Permian production",
	);
	assert.deepEqual(result.sources, ["https://example.org/source-a", "https://example.org/source-b"]);
	assert.deepEqual(result.findings, []);
	assert.equal(result.confidence, null);
});

test("missing source records and unavailable interpretation cannot manufacture factual findings", async () => {
	for (const sourceCount of [0, 25]) {
		const unbound = {
			topic: "Permian production",
			scope: "regional",
			fetchedContent: "",
			sourceCount,
		};
		const result = await synthesizeResearchWithLLM(unbound);
		assert.deepEqual(result.keyFindings, []);
	}
});
