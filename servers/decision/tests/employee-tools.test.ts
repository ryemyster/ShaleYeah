import assert from "node:assert/strict";
import { test } from "node:test";
import { investmentEmployeeTools } from "../src/employee-tools.js";
import { InvestmentPacketService } from "../src/investment-service.js";
import { investmentFixture, ref, who } from "./fixtures/investment.js";
import { reviewFixture } from "./fixtures/review.js";

test("configured Investment tools read actual evidence, compute source facts and record only exact reviewed private work", async () => {
	const f = await reviewFixture();
	try {
		const tools = investmentEmployeeTools({ service: f.service, reviewWorkflow: f.workflow, localPrincipal: who });
		const run = (name: string, args: unknown) => {
			const tool = tools.find((item) => item.name === name);
			assert.ok(tool, `Missing Investment tool: ${name}`);
			return tool.handler(tool.inputSchema.parse(args));
		};
		assert.equal(tools.length, 12);
		assert.equal(tools.filter((tool) => tool.type === "command").length, 2);
		assert.ok(!tools.some((tool) => /(?:^|_)(approve|decide|inspect|sign|file)(?:_|$)/.test(tool.name)));
		assert.equal((await run("read_investment_inputs", { taskRef: ref })).analysis.sourceArtifacts.length, 3);
		const source = await run("read_investment_source", { sourceRef: f.current.corpusSourceRef, maxChars: 80 });
		assert.equal(Array.from(source.analysis.text).length, 80);
		const metadata = await run("get_context_source_metadata", { sourceRef: f.current.corpusSourceRef });
		assert.deepEqual(metadata.analysis.sourceArtifact, source.analysis.sourceArtifact);
		assert.ok(!Object.hasOwn(metadata.analysis, "text"));
		const selected = { evidenceRef: f.quotes.case.evidenceRef, sectionId: "case" };
		assert.equal(
			(await run("read_investment_evidence", { taskRef: ref, ...selected, maxChars: 20 })).analysis.nextOffset,
			20,
		);
		assert.equal(
			(await run("cite_investment_evidence", { taskRef: ref, ...selected, quote: "Préface" })).analysis.citation.quote,
			"Préface",
		);
		for (const name of ["make_investment_decision", "calculate_bid_strategy", "analyze_portfolio_fit"])
			assert.equal((await run(name, { taskRef: ref })).analysis.investment.capitalApproval, false);
		const draft = await run("draft_investment_packet", { taskRef: ref, proposal: f.proposal, revision: "r2" });
		assert.equal(draft.analysis.work.artifact.revision, "r2");
		assert.equal(draft.analysis.investment.bid.totalSpend, "10500000.00");
		const pending = (await run("prepare_investment_review", { candidate: await f.candidate(), expectedHead: null }))
			.analysis;
		assert.equal(
			(await run("investment_review_status", { reviewId: pending.reviewId })).analysis.state,
			"awaiting-review",
		);
		await assert.rejects(
			run("record_investment_packet", {
				reviewId: pending.reviewId,
				packetDigest: pending.packetDigest,
				grantId: "forged",
			}),
			/approval_required/,
		);
		const approved = await f.workflow.decide(
			pending.reviewId,
			pending.packetDigest,
			"approve",
			"Exact private source packet reviewed",
			f.reviewer,
		);
		const request = { reviewId: approved.reviewId, packetDigest: approved.packetDigest, grantId: approved.grantId };
		assert.equal((await run("record_investment_packet", request)).analysis.stored, true);
		assert.equal((await run("record_investment_packet", request)).analysis.stored, true);
		assert.equal(f.workflow.findingCount(), 1);
	} finally {
		f.close();
	}
});

test("Investment tool identity comes from the host request and cannot be supplied as tool arguments", async () => {
	const f = investmentFixture(),
		tool = investmentEmployeeTools({ service: f.service }).find((row) => row.name === "read_investment_inputs");
	assert.ok(tool);
	await assert.rejects(tool.handler({ taskRef: ref }), /access_denied/);
	assert.throws(() => tool.inputSchema.parse({ taskRef: ref, principal: who }));
	assert.throws(() => tool.inputSchema.parse({ taskRef: ref, credential: "model-chosen" }));
	const context = { principal: who, policyId: "host", policyVersion: "r1", requestId: "request.investment" };
	const controller = new AbortController();
	controller.abort();
	await assert.rejects(tool.handler({ taskRef: ref }, context, controller.signal), /cancelled/);
	f.revoke();
	await assert.rejects(tool.handler({ taskRef: ref }, context));
});

test("Investment tool deadlines cancel stalled I/O without a fabricated success", async () => {
	const f = investmentFixture();
	let observed: AbortSignal | undefined;
	const service = new InvestmentPacketService({
		...f.options,
		fetchSource: async (_ref, _who, _op, signal) => {
			observed = signal;
			return new Promise(() => {});
		},
	});
	const tool = investmentEmployeeTools({ service, localPrincipal: who, timeoutMs: 15 }).find(
		(row) => row.name === "read_investment_inputs",
	);
	assert.ok(tool);
	await assert.rejects(tool.handler({ taskRef: ref }), /timeout/);
	assert.equal(observed?.aborted, true);
});

test("unconfigured Investment tooling advertises no work and invalid execution bounds fail closed", () => {
	assert.deepEqual(investmentEmployeeTools({}), []);
	assert.throws(() => investmentEmployeeTools({ timeoutMs: 0 }), /configuration/);
});

test("missing review runtime, invented approval and model-selected paths cannot prepare or execute work", async () => {
	const f = await reviewFixture();
	try {
		const tools = investmentEmployeeTools({ service: f.service, localPrincipal: who });
		const review = tools.find((row) => row.name === "prepare_investment_review");
		assert.ok(review);
		await assert.rejects(review.handler({ candidate: await f.candidate(), expectedHead: null }), /review_unavailable/);
		await assert.rejects(review.handler({ candidate: {}, expectedHead: null, approve: true }), /invalid_arguments/);
		const draft = tools.find((row) => row.name === "draft_investment_packet");
		assert.ok(draft);
		assert.throws(() =>
			draft.inputSchema.parse({ taskRef: ref, proposal: f.proposal, revision: "r1", outputPath: "/tmp/model-chosen" }),
		);
	} finally {
		f.close();
	}
});
