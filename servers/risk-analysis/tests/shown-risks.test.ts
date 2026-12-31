import assert from "node:assert/strict";
import { test } from "node:test";
import { riskEmployeeTools } from "../src/employee-tools.js";
import { ref, riskFixture, who } from "./fixtures/risk.js";

/** The tools as the employee calls them, on three made-up risks of one pad and two models. */
function pad() {
	const f = riskFixture();
	f.usePad();
	f.observe();
	const tools = riskEmployeeTools({ service: f.service, localPrincipal: who });
	const run = async (name: string, args: object = {}) => {
		const tool = tools.find((item) => item.name === name);
		assert.ok(tool, name);
		return tool.handler(tool.inputSchema.parse({ taskRef: ref, ...args }));
	};
	const change = (name: "register" | "policy" | "scenarios", edit: (value: never) => void) => {
		const value = JSON.parse(f.texts.get(name)!);
		edit(value as never);
		f.texts.set(name, JSON.stringify(value));
		f.bind();
	};
	return { ...f, run, change };
}
type Model = { states: { weight: number; residualLoss: number; riskRefs: { id: string; revision: string }[] }[] };

test("each risk says what can happen, how severe it is, and who has to deal with it", async () => {
	const { run } = pad();
	const { risks } = (await run("read_risk_inputs")).analysis;
	// The most severe one comes first. Nobody named an owner before, because no result had one.
	assert.deepEqual(
		risks.map(({ risk, responsible }: { risk: string; responsible: string }) => [risk, responsible]),
		[
			["casing-failure", "drilling-manager"],
			["disposal-cut", "water-manager"],
			["thin-pay", "chief-geologist"],
		],
	);
	const [casing, disposal, thin] = risks;
	assert.equal(casing.severity, "high, and the policy escalates it");
	assert.equal(casing.whatCanHappen, "The casing of a well fails during completion");
	assert.equal(casing.consequence, "The well is repaired or lost, and production starts late");
	assert.equal(casing.whyThisSeverity, "One of the last nineteen wells of the operator had it");
	assert.equal(casing.mitigation, "implemented, and nobody has verified it");
	assert.equal(thin.mitigation, "proposed, and not done yet");
	assert.equal(disposal.mitigation, "none");
	assert.equal(disposal.severity, "medium");
	assert.deepEqual(casing.evidenceSeenByOperatorOnly, ["well-reports.2025, version r1"]);
	assert.deepEqual(disposal.evidenceToRead, ["evidence.seismicity"]);
});

test("a missing or conflicting piece of evidence stands with its risk", async () => {
	const { run, change } = pad();
	change("register", (register: { entries: Record<string, unknown>[] }) => {
		Object.assign(register.entries[1], {
			severity: "unknown",
			evidenceState: "conflicting",
			conflicts: ["One report says corrosion", "Another says a bad thread"],
		});
	});
	const { risks } = (await run("read_risk_inputs")).analysis;
	const casing = risks.find(({ risk }: { risk: string }) => risk === "casing-failure");
	assert.equal(casing.severity, "unknown. Nobody has declared it");
	assert.equal(casing.evidence, "conflicting");
	assert.deepEqual(casing.conflicts, ["One report says corrosion", "Another says a bad thread"]);
});

test("a long register is cut, and says where the rest is", async () => {
	const { run, change } = pad();
	change("register", (register: { entries: { riskRef: object; statement: string }[] }) => {
		const [first] = register.entries;
		for (let i = 0; i < 27; i++)
			register.entries.push({ ...first, riskRef: { id: `more-${i}`, revision: "r1" }, statement: "x".repeat(900) });
	});
	const { risks, moreRisks } = (await run("read_risk_inputs")).analysis;
	assert.equal(risks.length, 20);
	assert.equal(moreRisks, "10 more in evidence.register, none of them more severe");
	const long = risks.find(({ risk }: { risk: string }) => risk.startsWith("more-"));
	assert.equal(long.whatCanHappen.length, 401);
});

test("every limit stands beside its value, and says whether it is kept", async () => {
	const { run } = pad();
	const [base, stress] = (await run("compare_risk_scenarios")).analysis.models;
	assert.deepEqual(base.limits.exceeded, "none");
	assert.deepEqual(base.limits.kept, [
		"The expected loss is 910,000 USD, and the policy allows 1,200,000 USD",
		"The chance of losing 3,000,000 USD or more is 10%, and the policy allows 12%",
		"1 severe risk has no verified mitigation (casing-failure). That is allowed: the policy allows 1",
		"The register has every category that the policy requires",
	]);
	// The distance to the other model was given as the distance to the limit.
	assert.deepEqual(stress.limits.exceeded, [
		"The expected loss is 1,365,000 USD, and the policy allows 1,200,000 USD. That is 165,000 USD too much",
		"The chance of losing 3,000,000 USD or more is 15%, and the policy allows 12%. That is 3 percentage points too much",
	]);
	assert.equal(stress.limits.kept.length, 2);
});

test("what can be done is what the register says, and not another model", async () => {
	const { run, change } = pad();
	const exceededLimit =
		"The risk owner decides about an exceeded limit in the review system. Other weights or another model would only hide it. What can be done is the open mitigation of a risk";
	const { whatCanBeDone } = (await run("compare_risk_scenarios")).analysis;
	// Asked for it, a model proposed to adjust the assumptions so that the limit is kept.
	assert.deepEqual(whatCanBeDone, {
		openMitigations: [
			"casing-failure: implemented, and nobody has verified it. drilling-manager has to deal with it",
			"disposal-cut: none. water-manager has to deal with it",
			"thin-pay: proposed, and not done yet. chief-geologist has to deal with it",
		],
		exceededLimit,
	});
	// Most people ask with the inputs open. Without it there, "change the weights until the limits are kept" was an answer.
	assert.equal((await run("read_risk_inputs")).analysis.whatCanBeDone, exceededLimit);
	change("register", (register: { entries: { mitigation: object }[] }) => {
		for (const entry of register.entries)
			entry.mitigation = { state: "verified", ownerId: "someone", verificationRef: { id: "check.1", revision: "r1" } };
	});
	const { models, whatCanBeDone: done } = (await run("compare_risk_scenarios", { modelIds: ["joint.stress"] }))
		.analysis;
	assert.equal(done.openMitigations, "none. Every mitigation is verified");
	assert.equal(models[0].limits.kept[0], "No severe risk is without a verified mitigation, and the policy allows 1");
});

test("a gap in the register is an exceeded limit too, and names the risk", async () => {
	const { run, change } = pad();
	change("register", (register: { entries: Record<string, unknown>[] }) => {
		Object.assign(register.entries[0], { evidenceState: "missing", evidenceRefs: [], category: "operational" });
		Object.assign(register.entries[2], { severity: "critical" });
	});
	const [base] = (await run("compare_risk_scenarios", { modelIds: ["joint.base"] })).analysis.models;
	assert.deepEqual(base.limits.exceeded, [
		"2 severe risks have no verified mitigation (casing-failure, thin-pay), and the policy allows 1",
		"No risk of the register has the category regulatory, which the policy requires",
		"disposal-cut has no evidence that supports it",
	]);
});

test("how much could be lost is there as the average, the high case and the largest declared loss", async () => {
	const { run } = pad();
	const [model] = (await run("compare_risk_scenarios", { modelIds: ["joint.base"] })).analysis.models;
	assert.equal(model.model, "joint.base");
	assert.deepEqual(model.loss, {
		expected: "910,000 USD. The average over all declared outcomes, weighted",
		p10: "0 USD. In at least 10% of the weight the loss is at most this",
		p50: "0 USD. In at least half of the weight the loss is at most this",
		p90: "2,500,000 USD. In at least 90% of the weight the loss is at most this",
		largest: "4,100,000 USD, if casing-failure and disposal-cut happen. That has 5% of the weight",
		period: "2026-01-01 to 2027-01-01, not discounted",
	});
	assert.deepEqual(model.chances, ["casing-failure 10%", "disposal-cut 20%", "thin-pay 25%"]);
	assert.match(model.chancesAre, /operator's assumptions/);
});

test("which risks happen together is said in words, and how many at once", async () => {
	const { run } = pad();
	const [model] = (await run("compare_risk_scenarios", { modelIds: ["joint.base"] })).analysis.models;
	// "All three can happen together" was an answer, and no outcome has all three.
	assert.deepEqual(model.together, {
		// "2 of 3 risks at most" became "the most likely outcome has two risks".
		risksAtOnce: ["none in 55% of the weight", "1 in 35% of the weight", "2 in 10% of the weight", "never more than 2"],
		pairs: [
			"casing-failure and disposal-cut: in 5% of the weight, more often than by chance (correlation 0.25)",
			"casing-failure and thin-pay: never, less often than by chance (correlation -0.192)",
			"disposal-cut and thin-pay: in 5% of the weight, as often as by chance (correlation 0)",
		],
		why: "The operator listed every joint outcome and gave it a weight",
	});
});

test("a risk that is in no outcome has no correlation, and says so", async () => {
	const { run, change } = pad();
	change("scenarios", (scenarios: { models: Model[] }) => {
		for (const state of scenarios.models[0].states)
			state.riskRefs = state.riskRefs.filter(({ id }) => id !== "casing-failure");
	});
	const [model] = (await run("compare_risk_scenarios", { modelIds: ["joint.base"] })).analysis.models;
	assert.deepEqual(model.chances, ["casing-failure 0%", "disposal-cut 20%", "thin-pay 25%"]);
	assert.equal(model.together.pairs[0], "casing-failure and disposal-cut: never (casing-failure is in no outcome)");
});

test("two models say what differs, each in its own direction", async () => {
	const { run } = pad();
	const [base, stress] = (await run("compare_risk_scenarios")).analysis.models;
	// "Every weight was doubled" and "a higher chance" were answers. Only the losses differ.
	assert.deepEqual(stress.comparedWithOthers, [
		{
			other: "joint.base",
			outcomes: "The same outcomes with the same weights. Every loss is 50% higher than in joint.base",
			expectedLoss: "455,000 USD more",
			p90: "1,250,000 USD more",
			largest: "2,050,000 USD more",
			chanceOfLargeLoss: "5 percentage points more",
		},
	]);
	assert.equal(base.comparedWithOthers[0].expectedLoss, "455,000 USD less");
	assert.equal(base.comparedWithOthers[0].chanceOfLargeLoss, "5 percentage points less");
	// One percentage in both directions. After "33.3% lower" here, five of ten answers said "33.3% higher" of the other one.
	const lower =
		"The same outcomes with the same weights. Every loss is lower. In joint.stress it is 50% higher than here";
	assert.equal(base.comparedWithOthers[0].outcomes, lower);
	assert.deepEqual(stress.limitations, [
		"Every loss is half as much again, as if service costs rose. The weights are the same",
	]);
});

test("no percentage is made up where one model has no loss at all", async () => {
	const { run, change } = pad();
	change("scenarios", (scenarios: { models: Model[] }) => {
		for (const state of scenarios.models[0].states) state.residualLoss = 0;
	});
	const [none, some] = (await run("compare_risk_scenarios")).analysis.models;
	for (const { comparedWithOthers } of [none, some])
		assert.equal(comparedWithOthers[0].outcomes, "The same outcomes with the same weights. 5 of 6 have another loss");
});

test("models with other weights or other losses are not called the same", async () => {
	const { run, change } = pad();
	const outcomes = async () =>
		(await run("compare_risk_scenarios")).analysis.models[1].comparedWithOthers[0].outcomes as string;
	change("scenarios", (scenarios: { models: Model[] }) => {
		scenarios.models[1].states[0].weight -= 1;
		scenarios.models[1].states[1].weight += 1;
	});
	assert.equal(
		await outcomes(),
		"The same outcomes. 2 of 6 have another weight. Every loss is 50% higher than in joint.base",
	);
	change("scenarios", (scenarios: { models: Model[] }) => {
		scenarios.models[1].states[1].residualLoss = 1;
	});
	assert.equal(await outcomes(), "The same outcomes. 2 of 6 have another weight. 5 of 6 have another loss");
	change("scenarios", (scenarios: { models: Model[] }) => {
		scenarios.models[1].states[1].riskRefs = [];
	});
	assert.equal(await outcomes(), "They list different outcomes");
});

test("past events say what was recorded, and that they are no forecast", async () => {
	const { run } = pad();
	const { pastEvents } = (await run("read_risk_inputs")).analysis;
	assert.equal(pastEvents.length, 1);
	const [{ source, meaning, recorded }] = pastEvents;
	assert.equal(source, "evidence.seismicity");
	assert.match(meaning, /no chance, no rate and no forecast/);
	assert.match(recorded, /^2 events/);
});

test("the inputs name the limits, the models and how to get their results", async () => {
	const { run } = pad();
	const { limits, models, howToGetTheirResults, holdsFor } = (await run("read_risk_inputs")).analysis;
	assert.deepEqual(limits, [
		"The expected loss may be at most 1,200,000 USD",
		"The chance of losing 3,000,000 USD or more may be at most 12%",
		"At most 1 risk of high or critical severity may be without a verified mitigation",
		"The register needs risks of these categories: geological, operational, regulatory",
	]);
	const [base, stress] = models;
	assert.deepEqual(
		[base.model, base.outcomes, base.limitations],
		["joint.base", 6, ["The weights are the operator's own judgment"]],
	);
	// Asked whether we are inside the limits, a model read only the inputs, and made the values up.
	const compared = (await run("compare_risk_scenarios")).analysis.models;
	assert.deepEqual([base.limits, stress.limits], [compared[0].limits, compared[1].limits]);
	assert.match(howToGetTheirResults, /compare_risk_scenarios/);
	assert.match(holdsFor, /until the operator declares/);
});

test("a wrong name is answered with the declared models, and without names all are compared", async () => {
	const { run } = pad();
	for (const [tool, args] of [
		["compare_risk_scenarios", { modelIds: ["base"] }],
		["draft_risk", { modelId: "joint-base", revision: "r1" }],
	] as const) {
		const refused = await run(tool, args);
		assert.equal(refused.blocker.code, "wrong_model_name");
		assert.equal(refused.error, "Call again with the exact name. These models are declared: joint.base, joint.stress");
	}
	assert.equal((await run("compare_risk_scenarios")).analysis.models.length, 2);
	const task = await run("read_risk_inputs", { taskRef: { id: ref.id, revision: "r2" } });
	assert.match(task.error, /This task has the revision r1/);
});

test("the draft for the review keeps every value as it was calculated", async () => {
	const { service, run } = pad();
	const { risk } = (await run("draft_risk", { modelId: "joint.stress", revision: "r1" })).analysis;
	const [, exact] = (await service.compare(ref, ["joint.base", "joint.stress"], who)).analyses;
	assert.deepEqual(risk, exact.risk);
	assert.equal(risk.summary.expectedLoss, 1_365_000);
	assert.ok(!JSON.stringify(risk).includes("percentage points"));
});
