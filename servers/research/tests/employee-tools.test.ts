import assert from "node:assert/strict";
import { test } from "node:test";
import { researchEmployeeTools } from "../src/employee-tools.js";
import { ResearchPacketService } from "../src/research-service.js";
import { ref, researchFixture, who, written } from "./fixtures/research.js";
import { reviewFixture } from "./fixtures/review.js";

test("configured Research tools read actual documents, compute source facts and record only exact reviewed private work", async () => {
	const f = await reviewFixture();
	try {
		const tools = researchEmployeeTools({ service: f.service, reviewWorkflow: f.workflow, localPrincipal: who });
		const run = (name: string, args: unknown) => {
			const tool = tools.find((item) => item.name === name);
			assert.ok(tool, `Missing Research tool: ${name}`);
			return tool.handler(tool.inputSchema.parse(args));
		};
		assert.equal(tools.length, 10);
		assert.equal(tools.filter((tool) => tool.type === "command").length, 2);
		assert.ok(!tools.some((tool) => /(?:^|_)(approve|decide|inspect|sign|file)(?:_|$)/.test(tool.name)));
		assert.equal((await run("read_research_inputs", { taskRef: ref })).analysis.sourceArtifacts.length, 3);
		const source = await run("read_research_source", { sourceRef: f.current.corpusSourceRef, maxChars: 80 });
		assert.equal(Array.from(source.analysis.text).length, 80);
		const metadata = await run("get_context_source_metadata", { sourceRef: f.current.corpusSourceRef });
		assert.deepEqual(metadata.analysis.sourceArtifact, source.analysis.sourceArtifact);
		assert.ok(!Object.hasOwn(metadata.analysis, "text"));
		const selected = { documentRef: { id: "doc.operator", revision: "r1" }, sectionId: "activity" };
		assert.equal(
			(await run("read_research_evidence", { taskRef: ref, ...selected, maxChars: 20 })).analysis.nextOffset,
			20,
		);
		assert.equal(
			(await run("cite_research_evidence", { taskRef: ref, ...selected, quote: "Préface" })).analysis.citation.quote,
			"Préface",
		);
		const { research: coverage } = (await run("check_research_coverage", { taskRef: ref })).analysis;
		assert.deepEqual([coverage.status, coverage.sourcesAgree], ["ready-for-review", "unknown"]);
		const draft = await run("draft_research_packet", { taskRef: ref, ...written(f.proposal), revision: "r2" });
		assert.equal(draft.analysis.work.artifact.revision, "r2");
		assert.equal(draft.analysis.research.findings[0].subject, "Acme");
		const pending = (await run("prepare_review", { candidate: await f.candidate(), expectedHead: null })).analysis;
		assert.equal((await run("get_review_status", { reviewId: pending.reviewId })).analysis.state, "awaiting-review");
		const forged = { reviewId: pending.reviewId, packetDigest: pending.packetDigest, grantId: "forged" };
		assert.equal((await run("record_research_packet", forged)).blocker.code, "approval_required");
		const approved = await f.workflow.decide(
			pending.reviewId,
			pending.packetDigest,
			"approve",
			"Exact private source packet reviewed",
			f.reviewer,
		);
		const request = { reviewId: approved.reviewId, packetDigest: approved.packetDigest, grantId: approved.grantId };
		assert.equal((await run("record_research_packet", request)).analysis.stored, true);
		assert.equal((await run("record_research_packet", request)).analysis.stored, true);
		assert.equal(f.workflow.findingCount(), 1);
	} finally {
		f.close();
	}
});

test("Research tool identity comes from the host request and cannot be supplied as tool arguments", async () => {
	const f = researchFixture(),
		tool = researchEmployeeTools({ service: f.service }).find((row) => row.name === "read_research_inputs");
	assert.ok(tool);
	assert.equal((await tool.handler({ taskRef: ref })).blocker.code, "access_denied");
	assert.throws(() => tool.inputSchema.parse({ taskRef: ref, principal: who }));
	assert.throws(() => tool.inputSchema.parse({ taskRef: ref, credential: "model-chosen" }));
	const context = { principal: who, policyId: "host", policyVersion: "r1", requestId: "request.research" };
	const controller = new AbortController();
	controller.abort();
	await assert.rejects(tool.handler({ taskRef: ref }, context, controller.signal), /cancelled/);
	f.revoke();
	assert.equal((await tool.handler({ taskRef: ref }, context)).success, false);
});

test("Research tool deadlines cancel stalled I/O without a fabricated success", async () => {
	const f = researchFixture();
	let observed: AbortSignal | undefined;
	const service = new ResearchPacketService({
		...f.options,
		fetchSource: async (_ref, _who, _op, signal) => {
			observed = signal;
			return new Promise(() => {});
		},
	});
	const tool = researchEmployeeTools({ service, localPrincipal: who, timeoutMs: 15 }).find(
		(row) => row.name === "read_research_inputs",
	);
	assert.ok(tool);
	assert.equal((await tool.handler({ taskRef: ref })).blocker.code, "timeout");
	assert.equal(observed?.aborted, true);
});

test("unconfigured Research tooling advertises no work and invalid execution bounds fail closed", () => {
	assert.deepEqual(researchEmployeeTools({}), []);
	assert.throws(() => researchEmployeeTools({ timeoutMs: 0 }), /configuration/);
});

test("missing review runtime, invented approval and model-selected paths cannot prepare or execute work", async () => {
	const f = await reviewFixture();
	try {
		const tools = researchEmployeeTools({ service: f.service, localPrincipal: who });
		const review = tools.find((row) => row.name === "prepare_review");
		assert.ok(review);
		const refused = await review.handler({ candidate: await f.candidate(), expectedHead: null });
		assert.equal(refused.blocker.code, "review_unavailable");
		assert.throws(() => review.inputSchema.parse({ candidate: {}, expectedHead: null, approve: true }));
		const draft = tools.find((row) => row.name === "draft_research_packet");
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

test("the server finds the quoted words, and says which quote is wrong", async () => {
	const f = researchFixture();
	const draft = researchEmployeeTools({ service: f.service, localPrincipal: who }).find(
		(row) => row.name === "draft_research_packet",
	);
	assert.ok(draft);
	const run = (args: object) => draft.handler(draft.inputSchema.parse({ taskRef: ref, revision: "r3", ...args }));
	const composed = (await run(written(f.proposal))).analysis;
	const canonical = await f.service.draft(ref, f.proposal, "r3", who);
	const { findings: first } = composed.research;
	assert.deepEqual(
		first.map((item: { citation: unknown }) => item.citation),
		canonical.research.findings.map((item) => item.citation),
	);
	assert.equal(first[1].id, "finding.2");
	assert.equal(composed.work.status, "ready_for_review");
	const wrong = written(f.proposal);
	wrong.findings[1].quote = "words that nobody wrote";
	const refused = await run(wrong);
	assert.equal(refused.success, false);
	assert.equal(refused.blocker.code, "quote_unavailable");
	assert.match(refused.error, /finding 2/);
	assert.throws(() => run({ ...written(f.proposal), version: "0.1.0" }));
});

test("no tool accepts a location, a path or a model of the caller's choice", () => {
	const f = researchFixture();
	const tools = researchEmployeeTools({ service: f.service, localPrincipal: who });
	const coverage = tools.find((row) => row.name === "check_research_coverage");
	assert.ok(coverage);
	for (const extra of [
		{ sources: ["http://127.0.0.1/private"] },
		{ outputPath: "/tmp/export" },
		{ invokeLLM: "model-selected-provider" },
	])
		assert.equal(coverage.inputSchema.safeParse({ taskRef: ref, ...extra }).success, false);
});
