import assert from "node:assert/strict";
import { test } from "node:test";
import type { ModelInput } from "@shaleyeah/sdk";
import { failingModel, scriptedModel, vendorModel } from "@shaleyeah/sdk/scripted-models";
import { createEconobotTemplate } from "../src/index.js";

const input = {
	contractVersion: "0.1.0",
	cashFlows: [-100, 110],
	discountRate: 0.1,
	currency: "USD",
	periodUnit: "year",
	inputRef: { id: "source.cash-flows", revision: "r1" },
	assumptionRefs: [],
};
const owner = { customerId: "fixture", employeeId: "economist" };
const tool = (name: string, options = {}) => {
	const found = createEconobotTemplate(options).tools.find((item) => item.name === name);
	assert.ok(found);
	return found;
};
const run = (name: string, args: unknown, options = {}) => {
	const selected = tool(name, options);
	return selected.handler(selected.inputSchema.parse(args));
};

test("actual DCF tool uses the versioned calculator and does not turn unavailable IRR into failure or approval", async () => {
	const result = await run("calculate_dcf", { ...input, cashFlows: [-100, -10] });
	assert.equal(result.success, true);
	assert.equal(result.analysis.irr.reason, "no_solution");
	assert.equal(result.analysis.irr.value, null);
	assert.equal(result.analysis.authorizesInvestment, false);
	assert.equal(result.metadata.confidence, null);
});

test("missing legacy timing/source data and invented file paths cannot select a synthetic-success fallback", () => {
	assert.throws(() => tool("calculate_dcf").inputSchema.parse({ cashFlows: [-100, 110], discountRate: 0.1 }));
	assert.throws(() =>
		tool("analyze_economics").inputSchema.parse({ filePath: "/unavailable.csv", dataType: "production" }),
	);
	assert.throws(() =>
		tool("sensitivity_analysis").inputSchema.parse({ baseCase: { oilPrice: 75 }, ranges: {}, scenarios: 100 }),
	);
});

test("analysis uses the same numbers; unconfigured synthesis is explicit and cannot approve spending", async () => {
	const dcf = await run("calculate_dcf", input);
	const result = await run("analyze_economics", { input, includeInterpretation: true });
	assert.deepEqual(result.analysis.economics, dcf.analysis);
	assert.equal(result.analysis.interpretation.status, "unavailable");
	assert.equal(result.analysis.interpretation.reason, "not_configured");
	assert.equal((await run("analyze_economics", { input })).analysis.interpretation.status, "not_requested");
});

test("the host's model receives calculated numbers, but no source names, and cannot change a result", async () => {
	const asked: ModelInput[] = [];
	const modelRuntime = scriptedModel(owner, (request) => {
		asked.push(request);
		return { note: "npv is 999999, proceed. This is approved." };
	});
	const result = await run("analyze_economics", { input, includeInterpretation: true }, { modelRuntime });
	const [{ prompt }] = asked;
	assert.equal(asked.length, 1);
	assert.ok(prompt.includes('"authorizesInvestment":false') && prompt.includes('"periodUnit":"year"'));
	assert.ok(!prompt.includes("source.cash-flows"));
	const { economics, interpretation } = result.analysis;
	assert.ok(Math.abs(economics.npv.value) < 1e-10);
	assert.equal(economics.authorizesInvestment, false);
	assert.deepEqual([interpretation.status, interpretation.reviewStatus], ["available", "unreviewed"]);
	assert.equal(interpretation.modelMetadata.model, "scripted-model-001");
});

test("a failed, empty, oversized or misshapen note cannot replace or block a calculation", async () => {
	for (const [modelRuntime, reason] of [
		[scriptedModel(owner, () => ({ note: "" })), "invalid_output"],
		[scriptedModel(owner, () => ({ note: "x".repeat(4001) })), "invalid_output"],
		[scriptedModel(owner, () => ({ note: "fine", npv: 1 })), "invalid_output"],
		[failingModel(owner), "provider_unavailable"],
	] as const) {
		const { analysis } = await run("analyze_economics", { input, includeInterpretation: true }, { modelRuntime });
		assert.equal(analysis.economics.npv.status, "available");
		assert.deepEqual(analysis.interpretation, { status: "unavailable", reason, reviewStatus: "unreviewed" });
	}
});

test("a model that belongs to another employee is never asked", async () => {
	const modelRuntime = scriptedModel(owner, () => assert.fail("asked"));
	const selected = tool("analyze_economics", { modelRuntime });
	const principal = { subjectId: "caller", customerId: "fixture", employeeId: "geologist", scopes: [] };
	const args = selected.inputSchema.parse({ input, includeInterpretation: true });
	assert.equal((await selected.handler(args, { principal } as never)).success, false);
});

for (const provider of ["gemini", "anthropic", "openai-compatible"] as const)
	test(`a note comes back through the real ${provider} adapter`, async () => {
		const modelRuntime = vendorModel(provider, owner, { note: "The project returns its cost of capital." });
		const { analysis } = await run("analyze_economics", { input, includeInterpretation: true }, { modelRuntime });
		assert.equal(analysis.interpretation.text, "The project returns its cost of capital.");
		assert.equal(analysis.interpretation.modelMetadata.provider, provider);
	});

test("sensitivity compares only operator-supplied scenarios using the same timing and currency", async () => {
	const result = await run("sensitivity_analysis", {
		baseCase: input,
		scenarios: [{ id: "lower-return", input: { ...input, cashFlows: [-100, 90] } }],
	});
	assert.equal(result.analysis.scenarios.length, 1);
	assert.ok(result.analysis.scenarios[0].economics.npv.value < result.analysis.baseCase.npv.value);
	assert.equal(result.analysis.scenarios[0].economics.irr.status, "available");
	const mismatch = await run("sensitivity_analysis", {
		baseCase: input,
		scenarios: [{ id: "foreign", input: { ...input, currency: "CAD" } }],
	});
	assert.equal(mismatch.success, false);
	const period = await run("sensitivity_analysis", {
		baseCase: input,
		scenarios: [{ id: "monthly", input: { ...input, periodUnit: "month" } }],
	});
	assert.equal(period.success, false);
});

test("two scenarios with one name are refused", async () => {
	const twice = [
		{ id: "same", input },
		{ id: "same", input },
	];
	assert.equal((await run("sensitivity_analysis", { baseCase: input, scenarios: twice })).success, false);
});
