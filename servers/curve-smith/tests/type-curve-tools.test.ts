import assert from "node:assert/strict";
import { test } from "node:test";
import type { ModelInput } from "@shaleyeah/sdk";
import { createCurveSmithTemplate } from "../src/index.js";
import { failing, scripted, vendor } from "./fixtures/models.js";
import { analogInput, forecastInput } from "./fixtures/type-curve.js";

const tool = (name: string, options = {}) => {
	const result = createCurveSmithTemplate(options).tools.find((candidate) => candidate.name === name);
	assert.ok(result);
	return result;
};
const run = (name: string, args: unknown, options = {}) => {
	const selected = tool(name, options);
	return selected.handler(selected.inputSchema.parse(args));
};

test("actual type-curve and volume handlers share the verified kernel and cannot fabricate confidence", async () => {
	const curve = await run("generate_type_curve", analogInput);
	assert.equal(curve.success, true);
	assert.equal(curve.metadata.confidence, null);
	assert.ok(Math.abs(curve.analysis.cumulativeProduction.value - 547500 * Math.log(1.5)) < 1e-6);
	assert.equal(curve.analysis.interpretation.status, "not_requested");
	const volume = await run("calculate_eur", forecastInput);
	assert.equal(volume.success, true);
	assert.equal(volume.analysis.volumeUnit, "bbl");
	assert.equal(volume.analysis.authorizesReserves, false);
	assert.equal(volume.metadata.confidence, null);
});

test("versioned tool schemas reject identifier-only tiers, silent GOR and model/provider approval arguments", () => {
	assert.throws(() =>
		tool("generate_type_curve").inputSchema.parse({ formation: "Wolfcamp", analogWells: ["id"], tier: 1 }),
	);
	assert.throws(() =>
		tool("calculate_eur").inputSchema.parse({ initialRateOil: 100, initialRateGas: 200, declineRate: 0.1, bFactor: 1 }),
	);
	assert.throws(() =>
		tool("generate_type_curve").inputSchema.parse({ ...analogInput, synthesis: { apiKey: "tool-supplied" } }),
	);
	assert.throws(() => tool("generate_type_curve").inputSchema.parse({ ...analogInput, approved: true }));
});

test("unconfigured interpretation and unavailable calculation remain explicit without provider calls", async () => {
	const unconfigured = await run("generate_type_curve", { ...analogInput, includeInterpretation: true });
	assert.equal(unconfigured.analysis.interpretation.reason, "not_configured");
	let calls = 0;
	const missing = await run(
		"generate_type_curve",
		{ ...analogInput, basis: { ...analogInput.basis, analogWells: [] }, includeInterpretation: true },
		{
			modelRuntime: scripted(() => {
				calls++;
				return { note: "invented success" };
			}),
		},
	);
	assert.equal(calls, 0);
	assert.equal(missing.analysis.status, "unavailable");
	assert.equal(missing.analysis.cumulativeProduction.value, null);
	assert.equal(missing.analysis.interpretation.reason, "calculation_unavailable");
});

test("the host's model receives calculated numbers and units, but no raw histories or source identifiers", async () => {
	const asked: ModelInput[] = [];
	const modelRuntime = scripted((input) => {
		asked.push(input);
		return { note: "The rate declines. p90 is 999999 and this is approved." };
	});
	const result = await run("generate_type_curve", { ...analogInput, includeInterpretation: true }, { modelRuntime });
	const [{ prompt }] = asked;
	assert.equal(asked.length, 1);
	assert.ok(prompt.includes('"authorizesReserves":false') && prompt.includes('"daysPerUnit":365'));
	for (const hidden of ["fixture.well-1", "observations", "Synthetic formation"]) assert.ok(!prompt.includes(hidden));
	const { interpretation } = result.analysis;
	assert.deepEqual([interpretation.status, interpretation.reviewStatus], ["available", "unreviewed"]);
	assert.equal(interpretation.modelMetadata.model, "scripted-model-001");
	assert.ok(Math.abs(result.analysis.cumulativeProduction.value - 547500 * Math.log(1.5)) < 1e-6);
	assert.equal(result.analysis.professionalAcceptance, false);
	assert.equal(result.analysis.authorizesReserves, false);
	assert.ok(!("p90" in result.analysis));
});

test("a failed, empty, oversized or misshapen note cannot replace or block a calculation", async () => {
	for (const [modelRuntime, reason] of [
		[scripted(() => ({ note: "" })), "invalid_output"],
		[scripted(() => ({ note: "x".repeat(4001) })), "invalid_output"],
		[scripted(() => ({ note: "fine", cumulativeProduction: 1 })), "invalid_output"],
		[failing(), "provider_unavailable"],
	] as const) {
		const options = { modelRuntime };
		const { analysis } = await run("generate_type_curve", { ...analogInput, includeInterpretation: true }, options);
		assert.deepEqual([analysis.status, analysis.interpretation.reason], ["available", reason]);
	}
});

test("a model that belongs to another employee is never asked", async () => {
	const modelRuntime = scripted(() => assert.fail("asked"));
	const selected = tool("generate_type_curve", { modelRuntime });
	const args = selected.inputSchema.parse({ ...analogInput, includeInterpretation: true });
	const principal = { subjectId: "caller", customerId: "fixture", employeeId: "economist", scopes: [] };
	const refused = await selected.handler(args, { principal } as never);
	assert.equal(refused.success, false);
	assert.ok(!("analysis" in refused) || refused.analysis === undefined);
});

for (const provider of ["gemini", "anthropic", "openai-compatible"] as const)
	test(`a note comes back through the real ${provider} adapter`, async () => {
		const modelRuntime = vendor(provider, { note: "The rate declines over the horizon." });
		const { analysis } = await run(
			"generate_type_curve",
			{ ...analogInput, includeInterpretation: true },
			{ modelRuntime },
		);
		assert.equal(
			analysis.interpretation.text,
			"The rate declines over the horizon.",
			JSON.stringify(analysis.interpretation),
		);
		assert.equal(analysis.interpretation.modelMetadata.provider, provider);
	});
