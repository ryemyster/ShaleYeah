import assert from "node:assert/strict";
import { test } from "node:test";
import { reporterEmployeeTools } from "../src/employee-tools.js";
import { ReportService } from "../src/report-service.js";
import { ref, reportFixture, who } from "./fixtures/report.js";
import { reviewFixture } from "./fixtures/review.js";

test("configured Reporter tools read reviewed work, assemble the report and store only an exact reviewed one", async () => {
	const f = await reviewFixture();
	try {
		const tools = reporterEmployeeTools({ service: f.service, reviewWorkflow: f.workflow, localPrincipal: who });
		const run = (name: string, args: unknown) => {
			const tool = tools.find((item) => item.name === name);
			assert.ok(tool, `Missing Reporter tool: ${name}`);
			return tool.handler(tool.inputSchema.parse(args));
		};
		assert.equal(tools.length, 9);
		assert.equal(tools.filter((tool) => tool.type === "command").length, 2);
		assert.ok(!tools.some((tool) => /(?:^|_)(approve|decide|inspect|publish|send)(?:_|$)/.test(tool.name)));
		const { works } = (await run("read_report_inputs", { taskRef: ref })).analysis;
		assert.equal(works.length, 2);
		const source = await run("read_report_source", { sourceRef: f.current.requirementsSourceRef, maxChars: 40 });
		assert.equal(Array.from(source.analysis.text).length, 40);
		const metadata = await run("get_context_source_metadata", { sourceRef: f.current.requirementsSourceRef });
		assert.ok(!Object.hasOwn(metadata.analysis, "text"));
		const work = await run("read_reviewed_work", { taskRef: ref, sourceId: works[0].sourceId });
		assert.equal(work.analysis.reviewed.findings[0].value, 0);
		const { openPoints } = (await run("check_report_sources", { taskRef: ref })).analysis;
		assert.deepEqual(openPoints, { conflicts: [], unknown: [], oldEvidence: [] });
		const draft = await run("draft_report", { taskRef: ref, ...f.proposal, revision: "r2" });
		assert.equal(draft.analysis.work.artifact.revision, "r2");
		const pending = (await run("prepare_review", { candidate: await f.candidate(), expectedHead: null })).analysis;
		assert.equal((await run("get_review_status", { reviewId: pending.reviewId })).analysis.state, "awaiting-review");
		const forged = { reviewId: pending.reviewId, packetDigest: pending.packetDigest, grantId: "forged" };
		assert.equal((await run("release_report", forged)).blocker.code, "approval_required");
		const { reviewId, packetDigest, grantId } = await f.workflow.decide(
			pending.reviewId,
			pending.packetDigest,
			"approve",
			"Exact private report reviewed",
			f.reviewer,
		);
		const request = { reviewId, packetDigest, grantId };
		assert.equal((await run("release_report", request)).analysis.stored, true);
		assert.equal((await run("release_report", request)).analysis.stored, true);
		assert.equal(f.workflow.findingCount(), 1);
	} finally {
		f.close();
	}
});

test("Reporter tool identity comes from the host request and cannot be supplied as tool arguments", async () => {
	const f = reportFixture(),
		tool = reporterEmployeeTools({ service: f.service }).find((row) => row.name === "read_report_inputs");
	assert.ok(tool);
	assert.equal((await tool.handler({ taskRef: ref })).blocker.code, "access_denied");
	assert.throws(() => tool.inputSchema.parse({ taskRef: ref, principal: who }));
	assert.throws(() => tool.inputSchema.parse({ taskRef: ref, credential: "model-chosen" }));
	const context = { principal: who, policyId: "host", policyVersion: "r1", requestId: "request.report" };
	const controller = new AbortController();
	controller.abort();
	await assert.rejects(tool.handler({ taskRef: ref }, context, controller.signal), /cancelled/);
	f.refuse("requirements", "source_unavailable");
	assert.equal((await tool.handler({ taskRef: ref }, context)).success, false);
});

test("Reporter tool deadlines cancel stalled I/O without a fabricated success", async () => {
	const f = reportFixture();
	let observed: AbortSignal | undefined;
	const service = new ReportService({
		...f.options,
		fetchSource: async (_ref, _who, _op, signal) => {
			observed = signal;
			return new Promise(() => {});
		},
	});
	const tool = reporterEmployeeTools({ service, localPrincipal: who, timeoutMs: 15 }).find(
		(row) => row.name === "read_report_inputs",
	);
	assert.ok(tool);
	assert.equal((await tool.handler({ taskRef: ref })).blocker.code, "timeout");
	assert.equal(observed?.aborted, true);
});

test("unconfigured Reporter tooling advertises no work and invalid execution bounds fail closed", () => {
	assert.deepEqual(reporterEmployeeTools({}), []);
	assert.throws(() => reporterEmployeeTools({ timeoutMs: 0 }), /configuration/);
});

test("missing review runtime, invented approval and model-selected paths cannot prepare or execute work", async () => {
	const f = await reviewFixture();
	try {
		const tools = reporterEmployeeTools({ service: f.service, localPrincipal: who });
		const review = tools.find((row) => row.name === "prepare_review");
		assert.ok(review);
		const refused = await review.handler({ candidate: await f.candidate(), expectedHead: null });
		assert.equal(refused.blocker.code, "review_unavailable");
		assert.throws(() => review.inputSchema.parse({ candidate: {}, expectedHead: null, approve: true }));
		const draft = tools.find((row) => row.name === "draft_report");
		assert.ok(draft);
		assert.throws(() =>
			draft.inputSchema.parse({
				taskRef: ref,
				...f.proposal,
				revision: "r1",
				outputPath: "/tmp/model-chosen",
			}),
		);
	} finally {
		f.close();
	}
});

test("a refused draft says what is wrong with it", async () => {
	const f = reportFixture();
	const draft = reporterEmployeeTools({ service: f.service, localPrincipal: who }).find(
		(row) => row.name === "draft_report",
	);
	assert.ok(draft);
	const run = (args: object) => draft.handler(draft.inputSchema.parse({ taskRef: ref, revision: "r3", ...args }));
	assert.equal((await run(f.proposal)).analysis.work.artifact.revision, "r3");
	const invented = await run({ ...f.proposal, summary: "Net pay is 14 ft." });
	assert.equal(invented.blocker.code, "unsupported_number");
	assert.match(invented.error, /14 stands in no source/);
	assert.throws(() => run({ ...f.proposal, publicationAllowed: true }));
});

test("no tool accepts a location, a path or a model of the caller's choice", () => {
	const f = reportFixture();
	const tools = reporterEmployeeTools({ service: f.service, localPrincipal: who });
	const coverage = tools.find((row) => row.name === "check_report_sources");
	assert.ok(coverage);
	for (const extra of [
		{ sources: ["http://127.0.0.1/private"] },
		{ outputPath: "/tmp/export" },
		{ invokeLLM: "model-selected-provider" },
	])
		assert.equal(coverage.inputSchema.safeParse({ taskRef: ref, ...extra }).success, false);
});
