import assert from "node:assert/strict";
import { test } from "node:test";
import { SourceAccessError } from "@shaleyeah/connectors";
import { marketEmployeeTools as employeeTools } from "../src/employee-tools.js";
import { MarketScenarioService, MarketServiceError } from "../src/market-service.js";
import { employeeFixture, who, written } from "./fixtures/employee.js";
import { reviewFixture } from "./fixtures/review.js";

test("Market tools expose actual comparisons and require exact enrolled human approval before private recording", async () => {
	const f = await reviewFixture();
	try {
		const tools = employeeTools({ service: f.service, reviewWorkflow: f.workflow, localPrincipal: who });
		const run = (name: string, args: unknown) => {
			const tool = tools.find((item) => item.name === name);
			assert.ok(tool, `Missing Market tool: ${name}`);
			return tool.handler(tool.inputSchema.parse(args));
		};
		assert.equal(tools.length, 8);
		assert.ok(!tools.some((tool) => /approve|decide|inspect|trade|bid|sign/.test(tool.name)));
		assert.equal((await run("read_market_inputs", { taskRef: f.ref() })).analysis.sourceArtifacts.length, 3);
		const source = await run("read_market_source", { sourceRef: f.current.seriesSourceRef, maxChars: 80 });
		assert.equal(Array.from(source.analysis.text).length, 80);
		const metadata = await run("get_context_source_metadata", { sourceRef: f.current.seriesSourceRef });
		assert.deepEqual(metadata.analysis.sourceArtifact, source.analysis.sourceArtifact);
		assert.ok(!Object.hasOwn(metadata.analysis, "text"));
		const calculated = (await run("calculate_market_scenarios", { taskRef: f.ref() })).analysis;
		assert.ok(Math.abs(calculated.market.comparison.meanDifferential + 0.2) < 1e-12);
		assert.ok(!Object.hasOwn(calculated, "work"));
		const draft = (await run("draft_market_scenario", { taskRef: f.ref(), ...written(f.proposal), revision: "r2" }))
			.analysis;
		assert.equal(draft.work.artifact.revision, "r2");
		assert.equal(draft.market.commercialAuthority, false);
		const pending = (await run("prepare_review", { candidate: await f.candidate(), expectedHead: null })).analysis;
		assert.equal((await run("get_review_status", { reviewId: pending.reviewId })).analysis.state, "awaiting-review");
		const forged = { reviewId: pending.reviewId, packetDigest: pending.packetDigest, grantId: "forged" };
		assert.equal((await run("record_market_scenarios", forged)).blocker.code, "approval_required");
		const approved = await f.workflow.decide(
			pending.reviewId,
			pending.packetDigest,
			"approve",
			"Exact private commercial scenarios reviewed",
			f.reviewer,
		);
		const request = { reviewId: approved.reviewId, packetDigest: approved.packetDigest, grantId: approved.grantId };
		assert.equal((await run("record_market_scenarios", request)).analysis.stored, true);
		assert.equal((await run("record_market_scenarios", request)).analysis.stored, true);
		assert.equal(f.workflow.findingCount(), 1);
	} finally {
		f.close();
	}
});

test("Market tool identity comes from the host and cannot be supplied through model arguments", async () => {
	const f = employeeFixture(),
		tool = employeeTools({ service: f.service }).find((item) => item.name === "read_market_inputs");
	assert.ok(tool);
	assert.equal((await tool.handler({ taskRef: f.ref() })).blocker.code, "access_denied");
	assert.throws(() => tool.inputSchema.parse({ taskRef: f.ref(), principal: who }));
	assert.throws(() => tool.inputSchema.parse({ taskRef: f.ref(), credential: "model-selected" }));
	const context = { principal: who, policyId: "host", policyVersion: "r1", requestId: "request.market" },
		controller = new AbortController();
	controller.abort();
	await assert.rejects(tool.handler({ taskRef: f.ref() }, context, controller.signal), /cancelled/);
	f.revoke();
	assert.equal((await tool.handler({ taskRef: f.ref() }, context)).success, false);
});

test("a refusal keeps its safe code, and any other failure shows nothing of what went wrong", async () => {
	const f = employeeFixture();
	const run = (name: string, args: object) => {
		const tool = employeeTools({ service: f.service, localPrincipal: who }).find((item) => item.name === name);
		assert.ok(tool);
		return tool.handler(tool.inputSchema.parse(args));
	};
	const fails = (error: Error) =>
		f.setFetcher(async () => {
			throw error;
		});
	for (const error of [new MarketServiceError("source_use_denied"), new SourceAccessError("access_denied")]) {
		fails(error);
		assert.equal((await run("read_market_inputs", { taskRef: f.ref() })).blocker.code, error.code);
	}
	fails(new Error("private-secret-token-and-path"));
	const hidden = await run("read_market_inputs", { taskRef: f.ref() });
	assert.equal(hidden.blocker.code, "verification_unavailable");
	assert.ok(!JSON.stringify(hidden).includes("private-secret"));
});

test("the employee writes words, and Market takes the series and the scenarios from the mandate", async () => {
	const f = employeeFixture();
	const draft = employeeTools({ service: f.service, localPrincipal: who }).find(
		(item) => item.name === "draft_market_scenario",
	);
	assert.ok(draft);
	const run = (args: object) => draft.handler(draft.inputSchema.parse({ taskRef: f.ref(), revision: "r3", ...args }));
	const composed = (await run(written(f.proposal))).analysis;
	const canonical = await f.service.draft(f.ref(), f.proposal, "r3", who);
	assert.deepEqual(composed.market, canonical.market);
	assert.deepEqual(composed.work, canonical.work);
	assert.equal(composed.work.status, "ready_for_review");
	// A price, a chosen series or an approval in the answer would look as if Market had taken it over.
	for (const extra of [{ version: "0.1.0" }, { scenarioIds: [] }, { price: 3.8 }, { commercialAuthority: true }])
		assert.throws(() => run({ ...written(f.proposal), ...extra }));
});

test("Market tool deadlines cancel stalled source I/O without returning success", async () => {
	const f = employeeFixture();
	let observed: AbortSignal | undefined;
	const service = new MarketScenarioService({
		...f.options,
		fetchSource: async (_ref, _who, _op, signal) => {
			observed = signal;
			return new Promise(() => {});
		},
	});
	const tool = employeeTools({ service, localPrincipal: who, timeoutMs: 15 }).find(
		(item) => item.name === "read_market_inputs",
	);
	assert.ok(tool);
	assert.equal((await tool.handler({ taskRef: f.ref() })).blocker.code, "timeout");
	assert.equal(observed?.aborted, true);
});

test("unconfigured employee tools are absent and invalid deadlines fail closed", () => {
	assert.deepEqual(employeeTools({}), []);
	assert.throws(() => employeeTools({ timeoutMs: 0 }), /configuration/);
});

test("missing review runtime and invented approval arguments cannot prepare a Market review", async () => {
	const f = await reviewFixture();
	try {
		const tool = employeeTools({ service: f.service, localPrincipal: who }).find(
			(item) => item.name === "prepare_review",
		);
		assert.ok(tool);
		const refused = await tool.handler({ candidate: await f.candidate(), expectedHead: null });
		assert.equal(refused.blocker.code, "review_unavailable");
		assert.throws(() => tool.inputSchema.parse({ candidate: {}, expectedHead: null, approve: true }));
	} finally {
		f.close();
	}
});
