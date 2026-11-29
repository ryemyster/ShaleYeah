import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import * as entry from "../src/index.js";

const source = {
	url: "https://example.org/report",
	text: "Acme reported 12 rigs.",
	status: 200,
	publishedAt: "2026-11-28T00:00:00Z",
	retrievedAt: "2026-11-29T00:00:00Z",
};
const query = { asOf: "2026-11-29T12:00:00Z", maxSourceAgeDays: 30, sources: [source.url] };
function template() {
	return entry.createResearchTemplate({
		collect: async () => [source],
		now: () => new Date(query.asOf),
		invokeLLM: async () =>
			JSON.stringify({ findings: [{ sourceUrl: source.url, quote: source.text, subject: "Acme" }] }),
	});
}

test("public tools preserve supported evidence and cannot expose the fabricated default helpers", async () => {
	const configured = template();
	assert.deepEqual(
		configured.tools.map((tool) => tool.name),
		["conduct_market_research", "analyze_competition"],
	);
	assert.equal("deriveDefaultCompetitorEntry" in entry, false);
	assert.equal("deriveDefaultResearchSummary" in entry, false);
	const tool = configured.tools[0];
	const result = await tool.handler(tool.inputSchema.parse({ topic: "Reported rig activity", ...query }));
	assert.equal(result.success, true);
	assert.equal(result.analysis.status, "ready_for_review");
	assert.deepEqual(result.analysis.keyFindings, [source.text]);
	assert.equal(result.analysis.confidence, null);
	assert.equal(result.analysis.professionalAcceptance, false);
	assert.ok(!tool.inputSchema.safeParse({ topic: "Rig activity", invokeLLM: "model-selected provider" }).success);
	assert.ok(!tool.inputSchema.safeParse({ topic: "Rig activity", sources: ["file:///private/data"] }).success);
});

test("competitive MCP result is a structured evidence object and optional export stays unreviewed", async () => {
	const directory = await fs.mkdtemp(path.join(os.tmpdir(), "research-result-"));
	try {
		const outputPath = path.join(directory, "research.json"),
			tool = template().tools[1];
		const result = await tool.handler(
			tool.inputSchema.parse({ region: "Permian Basin", competitors: ["Acme"], outputPath, ...query }),
		);
		assert.equal(result.success, true);
		assert.equal(Object.hasOwn(result.analysis, "0"), false);
		assert.deepEqual(result.analysis.competitors[0].activities, [source.text]);
		assert.equal(result.analysis.competitors[0].threatLevel, null);
		assert.equal(result.analysis.matchScore, undefined);
		const stored = JSON.parse(await fs.readFile(outputPath, "utf8"));
		assert.equal(stored.reviewStatus, "unreviewed");
		assert.equal(stored.memoryPromotionAllowed, false);
		assert.equal((await fs.stat(outputPath)).mode & 0o077, 0);
	} finally {
		await fs.rm(directory, { recursive: true, force: true });
	}
});

test("the default shared SDK model path defers without a credential or live request", async () => {
	const module = new URL("../src/tools/market-research.ts", import.meta.url).href;
	const code = `const { synthesizeResearchWithLLM } = await import(${JSON.stringify(module)});
const result = await synthesizeResearchWithLLM(${JSON.stringify({ topic: "Rig activity", scope: "regional", sourceRecords: [source], asOf: query.asOf, maxSourceAgeDays: 30 })}, { now: () => new Date(${JSON.stringify(query.asOf)}) });
process.stdout.write(JSON.stringify(result));`;
	const result = await promisify(execFile)(process.execPath, ["--import", "tsx", "--input-type=module", "-e", code], {
		env: { ...process.env, ANTHROPIC_API_KEY: "" },
		timeout: 10000,
	});
	const actual = JSON.parse(result.stdout);
	assert.equal(actual.status, "deferred");
	assert.deepEqual(actual.findings, []);
	assert.ok(actual.coverageGaps.some((gap: { code: string }) => gap.code === "model_unavailable"));
	assert.deepEqual(actual.sources, [source.url]);
});

test("public competitor queries check sensitive labels before producing normalized metadata", async () => {
	const secret = "Private Deal Alpha";
	let collections = 0,
		modelCalls = 0;
	const configured = entry.createResearchTemplate({
		sensitiveValues: [secret],
		now: () => new Date(query.asOf),
		collect: async () => {
			collections++;
			return [source];
		},
		invokeLLM: async () => {
			modelCalls++;
			return JSON.stringify({ findings: [] });
		},
	});
	const tool = configured.tools[1];
	const result = await tool.handler(tool.inputSchema.parse({ region: secret, ...query }));
	assert.equal(collections, 0);
	assert.equal(modelCalls, 0);
	assert.equal(result.analysis.status, "deferred");
	assert.equal(result.analysis.normalizedRegion, undefined);
	assert.ok(!JSON.stringify(result).includes(secret));
});
