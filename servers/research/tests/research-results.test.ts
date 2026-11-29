import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { performCompetitiveAnalysis } from "../src/tools/competitive-analysis.js";
import { performMarketResearch } from "../src/tools/market-research.js";
import type { FetchResult } from "../src/tools/web-fetch.js";

// Synthetic source excerpts; these are test observations, not live operator data.
const asOf = "2026-11-29T12:00:00Z";
const quoteA = "Acme reported 12 active rigs.";
const quoteB = "Acme reported 9 active rigs.";
const sourceA = {
	url: "https://example.org/report-a",
	text: `Préface 🛢️\n${quoteA}\nThis synthetic report is attributed to source A.`,
	status: 200,
	publishedAt: "2026-11-28T00:00:00Z",
	retrievedAt: "2026-11-29T10:00:00Z",
};
const sourceB = { ...sourceA, url: "https://example.org/report-b", text: quoteB };
const request = {
	topic: "Reported rig activity",
	scope: "regional",
	timeframe: "current",
	sources: [sourceA.url, sourceB.url],
	asOf,
	maxSourceAgeDays: 30,
};
const finding = (source = sourceA, quote = quoteA) => ({ sourceUrl: source.url, quote, subject: "Acme" });
const proposal = {
	findings: [finding()],
	interpretation: { text: "The source-reported figure needs relevance review.", sourceUrls: [sourceA.url] },
	disagreements: [],
};
function host(records: FetchResult[] = [sourceA], response: unknown = proposal) {
	let calls = 0;
	const prompts: string[] = [];
	return {
		options: {
			collect: async () => records,
			invokeLLM: async (options: { prompt: string }) => {
				calls++;
				prompts.push(options.prompt);
				return JSON.stringify(response);
			},
			now: () => new Date(asOf),
		},
		calls: () => calls,
		prompts,
	};
}

test("actual quoted evidence survives with normalized UTF-8 provenance and unverified interpretation", async () => {
	const h = host();
	const result = await performMarketResearch({ ...request, sources: [sourceA.url] }, h.options);
	assert.equal(h.calls(), 1);
	assert.equal(result.status, "ready_for_review");
	assert.deepEqual(result.keyFindings, [quoteA]);
	assert.deepEqual(result.sources, [sourceA.url]);
	assert.equal(result.findings[0].status, "source_reported");
	assert.deepEqual(result.findings[0].citation, {
		sourceUrl: sourceA.url,
		normalizedTextSha256: createHash("sha256").update(sourceA.text).digest("hex"),
		startByte: 17,
		endByte: 46,
		quote: quoteA,
	});
	assert.equal(result.sourceRecords[0].publishedAt, sourceA.publishedAt);
	assert.equal(result.sourceRecords[0].retrievedAt, sourceA.retrievedAt);
	assert.equal(result.interpretation?.status, "unverified");
	assert.equal(result.reviewStatus, "unreviewed");
	assert.equal(result.professionalAcceptance, false);
	assert.equal(result.memoryPromotionAllowed, false);
	assert.equal(result.confidence, null);
	assert.deepEqual(result.priceForecasts, []);
	assert.deepEqual(result.marketTrends, []);
	assert.deepEqual(result.competitiveIntelligence, []);
	assert.ok(h.prompts[0].includes(sourceA.url) && h.prompts[0].includes(quoteA));
});

test("missing sources never call the model or invent companies, threats or market data", async () => {
	const h = host([]);
	const market = await performMarketResearch(request, h.options);
	const competitors = await performCompetitiveAnalysis({ region: "Permian", competitors: [] }, h.options);
	assert.equal(h.calls(), 0);
	assert.equal(market.status, "deferred");
	assert.deepEqual(market.keyFindings, []);
	assert.deepEqual(market.sources, []);
	assert.deepEqual(competitors.competitors, []);
	assert.deepEqual(competitors.findings, []);
	assert.ok(market.coverageGaps.some((gap) => gap.code === "no_usable_sources"));
});

test("an unavailable model retains source metadata and a safe gap without replacement facts", async () => {
	const h = host();
	h.options.invokeLLM = async () => {
		throw new Error("private provider details must stay private");
	};
	const result = await performMarketResearch(request, h.options);
	assert.equal(result.status, "deferred");
	assert.deepEqual(result.findings, []);
	assert.deepEqual(result.sources, [sourceA.url]);
	assert.ok(result.coverageGaps.some((gap) => gap.code === "model_unavailable"));
	assert.ok(!JSON.stringify(result).includes("private provider details"));
});

test("contradictory reports remain separately attributed and proposed disagreement stays unverified", async () => {
	const h = host([sourceA, sourceB], {
		findings: [finding(), finding(sourceB, quoteB)],
		disagreements: [{ text: "Reported counts differ; do not average them.", sourceUrls: [sourceA.url, sourceB.url] }],
	});
	const result = await performMarketResearch(request, h.options);
	assert.deepEqual(result.keyFindings, [quoteA, quoteB]);
	assert.deepEqual(
		result.findings.map((item) => item.citation.sourceUrl),
		[sourceA.url, sourceB.url],
	);
	assert.equal(result.disagreements[0].status, "unverified");
	assert.equal(result.confidence, null);
	assert.ok(!result.summary.includes("10.5"));
});

test("stale sources fail the explicit freshness requirement and unknown dates stay visible", async () => {
	const stale = host([{ ...sourceA, publishedAt: "2025-01-01T00:00:00Z" }]);
	const old = await performMarketResearch(request, stale.options);
	assert.equal(stale.calls(), 0);
	assert.deepEqual(old.findings, []);
	assert.ok(old.coverageGaps.some((gap) => gap.code === "source_stale"));
	for (const publishedAt of [undefined, null]) {
		const unknown = host([{ ...sourceA, publishedAt }]);
		const partial = await performMarketResearch(request, unknown.options);
		assert.equal(partial.status, "partial");
		assert.deepEqual(partial.keyFindings, [quoteA]);
		assert.equal(partial.sourceRecords[0].publishedAt, null);
		assert.ok(partial.coverageGaps.some((gap) => gap.code === "publication_date_unknown"));
	}
});

test("a model cannot attach an unrelated quote, fabricated URL, paraphrase or authority to a finding", async () => {
	for (const bad of [
		{ findings: [finding(sourceA, "Acme increased production by 80%.")] },
		{ findings: [{ ...finding(), sourceUrl: "https://example.org/invented" }] },
		{ findings: [{ ...finding(), statement: "Acme is a high threat competitor." }] },
		{ ...proposal, approved: true },
		{ ...proposal, dataSource: "verified-live" },
	]) {
		const h = host([sourceA], bad);
		const result = await performMarketResearch(request, h.options);
		assert.equal(result.status, "deferred");
		assert.deepEqual(result.findings, []);
		assert.equal(result.professionalAcceptance, false);
	}
});

test("competitive research retains cited reported activity and leaves unsupported fields unknown", async () => {
	const h = host();
	const result = await performCompetitiveAnalysis(
		{ region: "Permian", competitors: ["Acme", "No Evidence"], sources: [sourceA.url], asOf, maxSourceAgeDays: 30 },
		h.options,
	);
	assert.deepEqual(result.competitors[0].activities, [quoteA]);
	assert.equal(result.competitors[0].threatLevel, null);
	assert.equal(result.competitors[0].strategy, null);
	assert.equal(result.competitors[0].identityStatus, "unverified");
	assert.deepEqual(result.competitors[1].activities, []);
	assert.equal(result.competitors[1].threatLevel, null);
	assert.ok(result.coverageGaps.some((gap) => gap.code === "competitor_not_supported"));
});

test("source count cannot hide an uncited or failed source", async () => {
	const h = host([
		sourceA,
		sourceB,
		{ ...sourceB, url: "https://example.org/failed", error: "private failure", text: "" },
	]);
	const result = await performMarketResearch({ ...request, sources: undefined }, h.options);
	assert.equal(result.status, "partial");
	assert.ok(result.coverageGaps.some((gap) => gap.code === "source_not_cited" && gap.sourceUrl === sourceB.url));
	assert.ok(result.coverageGaps.some((gap) => gap.code === "retrieval_failed"));
	assert.ok(!JSON.stringify(result).includes("private failure"));
});

test("known secrets in source text or model output cannot be sent onward or returned", async () => {
	const secret = "fixture-private-credential";
	const h = host([{ ...sourceA, text: sourceA.text + secret }]);
	const result = await performMarketResearch(request, { ...h.options, sensitiveValues: [secret] });
	assert.equal(h.calls(), 0);
	assert.deepEqual(result.findings, []);
	assert.ok(!JSON.stringify(result).includes(secret));
	const provider = host([sourceA], { ...proposal, interpretation: { text: secret, sourceUrls: [sourceA.url] } });
	const blocked = await performMarketResearch(request, { ...provider.options, sensitiveValues: [secret] });
	assert.deepEqual(blocked.findings, []);
	assert.ok(!JSON.stringify(blocked).includes(secret));
});

test("failed collection returns a safe deferral without using raw exception details as a source", async () => {
	const h = host();
	h.options.collect = async () => {
		throw new Error("private path / customer detail");
	};
	const result = await performMarketResearch(request, h.options);
	assert.equal(result.status, "deferred");
	assert.deepEqual(result.sources, []);
	assert.deepEqual(result.keyFindings, []);
	assert.ok(result.coverageGaps.some((gap) => gap.code === "collection_unavailable"));
	assert.ok(!JSON.stringify(result).includes("private path"));
});

test("escaped secrets are checked after decoding model JSON", async () => {
	const secret = "fixture-private-credential",
		h = host();
	h.options.invokeLLM = async () =>
		JSON.stringify({
			...proposal,
			interpretation: { text: secret, sourceUrls: [sourceA.url] },
		}).replace("fixture-private-credential", "fixture-priv\\u0061te-credential");
	const result = await performMarketResearch(request, { ...h.options, sensitiveValues: [secret] });
	assert.deepEqual(result.findings, []);
	assert.equal(result.interpretation, null);
	assert.ok(!JSON.stringify(result).includes(secret));
});

test("invalid or failed host clocks produce a safe deferral without inventing an as-of date", async () => {
	for (const now of [
		() => new Date(Number.NaN),
		() => {
			throw new Error("private clock detail");
		},
	]) {
		const h = host();
		const result = await performMarketResearch(request, { ...h.options, now });
		assert.equal(result.status, "deferred");
		assert.equal(result.asOf, null);
		assert.equal(h.calls(), 0);
		assert.ok(!JSON.stringify(result).includes("private clock detail"));
	}
});

test("a source retrieved during collection is validated at collection completion", async () => {
	const started = Date.parse(asOf),
		h = host([{ ...sourceA, retrievedAt: "2026-11-29T12:00:01Z" }]);
	let reads = 0;
	h.options.now = () => new Date(started + reads++ * 2000);
	const result = await performMarketResearch({ ...request, sources: [sourceA.url] }, h.options);
	assert.deepEqual(result.keyFindings, [quoteA]);
	assert.equal(result.asOf, asOf);
	assert.equal(result.sourceRecords[0].retrievedAt, "2026-11-29T12:00:01Z");
});

test("explicit null interpretation and subject retain otherwise valid source evidence", async () => {
	const h = host([sourceA], { findings: [{ ...finding(), subject: null }], interpretation: null, disagreements: null });
	const result = await performMarketResearch({ ...request, sources: [sourceA.url] }, h.options);
	assert.deepEqual(result.keyFindings, [quoteA]);
	assert.equal(result.interpretation, null);
	assert.equal(result.findings[0].subject, null);
	assert.deepEqual(result.disagreements, []);
});

test("the requested competitor analysis type reaches the interpretation question", async () => {
	const h = host();
	await performCompetitiveAnalysis(
		{ region: "Permian", analysisType: "strategy", sources: [sourceA.url], asOf, maxSourceAgeDays: 30 },
		h.options,
	);
	const input = JSON.parse(h.prompts[0].split("INPUT_JSON\n")[1]);
	assert.ok(input.question.topic.includes("strategy"));
});

test("known credentials encoded in source URL components never reach the model", async () => {
	const secret = "fixture-private-credential",
		encoded = "fixture%2Dprivate%2Dcredential";
	for (const url of [`https://example.org/report?note=${encoded}`, `https://example.org/${encoded}/report`]) {
		for (const sources of [[url], undefined]) {
			const h = host([{ ...sourceA, url }]);
			const result = await performMarketResearch({ ...request, sources }, { ...h.options, sensitiveValues: [secret] });
			assert.equal(h.calls(), 0);
			assert.deepEqual(result.findings, []);
			assert.ok(!JSON.stringify(result).includes(encoded));
		}
	}
});
