import assert from "node:assert/strict";
import { test } from "node:test";
import { qaEmployeeTools } from "../src/employee-tools.js";
import { QAService } from "../src/qa-service.js";
import { qaFixture, ref, who, written } from "./fixtures/qa.js";
import { reviewFixture } from "./fixtures/review.js";

test("configured QA tools check actual data, keep the result and record only an exact reviewed disposition", async () => {
	const f = await reviewFixture();
	try {
		const tools = qaEmployeeTools({ service: f.service, reviewWorkflow: f.workflow, localPrincipal: who });
		const run = (name: string, args: unknown) => {
			const tool = tools.find((item) => item.name === name);
			assert.ok(tool, `Missing QA tool: ${name}`);
			return tool.handler(tool.inputSchema.parse(args));
		};
		assert.equal(tools.length, 9);
		assert.equal(tools.filter((tool) => tool.type === "command").length, 2);
		assert.ok(!tools.some((tool) => /(?:^|_)(approve|decide|inspect|waive|certify)(?:_|$)/.test(tool.name)));
		assert.equal((await run("read_quality_inputs", { taskRef: ref })).analysis.sourceArtifacts.length, 4);
		const source = await run("read_quality_source", { sourceRef: f.current.profileSourceRef, maxChars: 80 });
		assert.equal(Array.from(source.analysis.text).length, 80);
		const metadata = await run("get_context_source_metadata", { sourceRef: f.current.profileSourceRef });
		assert.deepEqual(metadata.analysis.sourceArtifact, source.analysis.sourceArtifact);
		assert.ok(!Object.hasOwn(metadata.analysis, "text"));
		const { resultRef, summary } = (await run("run_quality_tests", { taskRef: ref })).analysis;
		assert.deepEqual([summary.status, summary.counts.failed], ["FAIL", 1]);
		const report = await run("generate_quality_report", { taskRef: ref, resultRef });
		assert.deepEqual(report.analysis.summary, summary);
		const draft = await run("draft_disposition", { taskRef: ref, ...written(f.proposal), revision: "r2" });
		assert.equal(draft.analysis.work.artifact.revision, "r2");
		assert.deepEqual(draft.analysis.disposition.observedReport.resultRef, resultRef);
		const pending = (await run("prepare_review", { candidate: await f.candidate(), expectedHead: null })).analysis;
		assert.equal((await run("get_review_status", { reviewId: pending.reviewId })).analysis.state, "awaiting-review");
		const forged = { reviewId: pending.reviewId, packetDigest: pending.packetDigest, grantId: "forged" };
		assert.equal((await run("record_disposition", forged)).blocker.code, "approval_required");
		const { reviewId, packetDigest, grantId } = await f.workflow.decide(
			pending.reviewId,
			pending.packetDigest,
			"approve",
			"Exact private disposition reviewed",
			f.reviewer,
		);
		const request = { reviewId, packetDigest, grantId };
		assert.equal((await run("record_disposition", request)).analysis.stored, true);
		assert.equal((await run("record_disposition", request)).analysis.stored, true);
		assert.equal(f.workflow.findingCount(), 1);
	} finally {
		f.close();
	}
});

test("QA tool identity comes from the host request and cannot be supplied as tool arguments", async () => {
	const f = qaFixture(),
		tool = qaEmployeeTools({ service: f.service }).find((row) => row.name === "read_quality_inputs");
	assert.ok(tool);
	assert.equal((await tool.handler({ taskRef: ref })).blocker.code, "access_denied");
	assert.throws(() => tool.inputSchema.parse({ taskRef: ref, principal: who }));
	assert.throws(() => tool.inputSchema.parse({ taskRef: ref, credential: "model-chosen" }));
	const context = { principal: who, policyId: "host", policyVersion: "r1", requestId: "request.qa" };
	const controller = new AbortController();
	controller.abort();
	await assert.rejects(tool.handler({ taskRef: ref }, context, controller.signal), /cancelled/);
	f.refuse("rules", "source_unavailable");
	assert.equal((await tool.handler({ taskRef: ref }, context)).success, false);
	f.close();
});

test("QA tool deadlines cancel stalled I/O without a fabricated success", async () => {
	const f = qaFixture();
	let observed: AbortSignal | undefined;
	const service = new QAService({
		...f.options,
		fetchSource: async (_ref, _who, _op, signal) => {
			observed = signal;
			return new Promise(() => {});
		},
	});
	const tool = qaEmployeeTools({ service, localPrincipal: who, timeoutMs: 15 }).find(
		(row) => row.name === "read_quality_inputs",
	);
	assert.ok(tool);
	assert.equal((await tool.handler({ taskRef: ref })).blocker.code, "timeout");
	assert.equal(observed?.aborted, true);
	f.close();
});

test("unconfigured QA tooling advertises no work and invalid execution bounds fail closed", () => {
	assert.deepEqual(qaEmployeeTools({}), []);
	assert.throws(() => qaEmployeeTools({ timeoutMs: 0 }), /configuration/);
});

test("missing review runtime, invented approval and model-selected paths cannot prepare or execute work", async () => {
	const f = await reviewFixture();
	try {
		const tools = qaEmployeeTools({ service: f.service, localPrincipal: who });
		const review = tools.find((row) => row.name === "prepare_review");
		assert.ok(review);
		const refused = await review.handler({ candidate: await f.candidate(), expectedHead: null });
		assert.equal(refused.blocker.code, "review_unavailable");
		assert.throws(() => review.inputSchema.parse({ candidate: {}, expectedHead: null, approve: true }));
		const draft = tools.find((row) => row.name === "draft_disposition");
		assert.ok(draft);
		assert.throws(() =>
			draft.inputSchema.parse({
				taskRef: ref,
				...written(f.proposal),
				revision: "r1",
				outputPath: "/tmp/model-chosen",
			}),
		);
	} finally {
		f.close();
	}
});

test("a refused disposition says what the owner allows, and without a review the same draft is possible", async () => {
	const f = qaFixture();
	const draft = qaEmployeeTools({ service: f.service, localPrincipal: who }).find(
		(row) => row.name === "draft_disposition",
	);
	assert.ok(draft);
	const run = (args: object) => draft.handler(draft.inputSchema.parse({ taskRef: ref, revision: "r3", ...args }));
	assert.equal((await run(written(f.proposal))).blocker.code, "no_result");
	await f.service.run(ref, who);
	const { analysis } = await run(written(f.proposal));
	assert.deepEqual(analysis.disposition, (await f.service.draft(ref, f.proposal, "r3", who)).disposition);
	const refused = await run({ ...written(f.proposal), repairOwner: "somebody" });
	assert.equal(refused.blocker.code, "disposition_denied");
	assert.match(refused.error, /one of data-owner/);
	assert.throws(() => run({ ...written(f.proposal), approved: true }));
	f.close();
});

test("no tool accepts a location, a path or a model of the caller's choice", () => {
	const f = qaFixture();
	const tools = qaEmployeeTools({ service: f.service, localPrincipal: who });
	const check = tools.find((row) => row.name === "run_quality_tests");
	assert.ok(check);
	for (const extra of [
		{ sources: ["http://127.0.0.1/private"] },
		{ outputPath: "/tmp/export" },
		{ invokeLLM: "model-selected-provider" },
	])
		assert.equal(check.inputSchema.safeParse({ taskRef: ref, ...extra }).success, false);
	f.close();
});
