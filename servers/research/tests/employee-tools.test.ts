import assert from "node:assert/strict";
import test from "node:test";
import { createResearchTemplate } from "../src/index.js";
import { ref, researchFixture, who } from "./fixtures/research.js";

test("the unconfigured service exposes no tool that can infer sources, files, credentials or review rights", () => {
	assert.deepEqual(createResearchTemplate().tools, []);
});
test("market and competitor purposes preserve current source coverage and cannot accept arbitrary locators or output paths", async () => {
	const f = researchFixture();
	const tools = createResearchTemplate({ service: f.service, localPrincipal: who }).tools;
	for (const name of ["conduct_market_research", "analyze_competition"]) {
		const selected = tools.find((t) => t.name === name)!;
		for (const args of [
			{ taskRef: ref, sources: ["http://127.0.0.1/private"] },
			{ taskRef: ref, outputPath: "/tmp/export" },
			{ taskRef: ref, invokeLLM: "model-selected-provider" },
		])
			assert.equal(selected.inputSchema.safeParse(args).success, false);
	}
	const market = tools.find((t) => t.name === "conduct_market_research")!;
	const result = await market.handler({ taskRef: ref });
	assert.equal(result.success, true);
	assert.equal(result.analysis.research.sourceRecords.length, 2);
	assert.equal(result.analysis.queryType, "market");
	await assert.rejects(tools.find((t) => t.name === "analyze_competition")!.handler({ taskRef: ref }));
	f.plan.queryType = "competition";
	f.texts.set("plan", JSON.stringify(f.plan));
	f.bind();
	assert.equal(
		(await tools.find((t) => t.name === "analyze_competition")!.handler({ taskRef: ref })).analysis.queryType,
		"competition",
	);
	assert.ok(!tools.some((t) => /approve|decide/.test(t.name)));
});
test("missing principal, cancellation, invalid arguments and failed content guards cannot emit a packet", async () => {
	const f = researchFixture();
	const tool = createResearchTemplate({ service: f.service }).tools[0];
	await assert.rejects(tool.handler({ taskRef: ref }));
	const configured = createResearchTemplate({ service: f.service, localPrincipal: who }).tools[0];
	await assert.rejects(configured.handler({ taskRef: ref }, undefined, AbortSignal.abort()));
	await assert.rejects(configured.handler({ taskRef: { id: "bad" } }));
	f.setGuard(async () => false);
	await assert.rejects(configured.handler({ taskRef: ref }));
});
