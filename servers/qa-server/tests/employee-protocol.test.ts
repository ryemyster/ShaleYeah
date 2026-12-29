import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { localBindingFixture } from "./fixtures/local-binding.js";
import { ref, written } from "./fixtures/qa.js";

test("generic MCP client and separate enrolled operator inspect, revise and recover exact QA packet review", async () => {
	const f = await localBindingFixture({ liveClock: true });
	let client: Client | undefined;
	const env = { PATH: process.env.PATH ?? "", QA_CONFIG_FILE: f.file };
	let sequence = 0;
	const call = (name: string, args: Record<string, unknown>) =>
		client!.callTool({
			name,
			arguments: args,
			_meta: {
				"org.shaleyeah/correlation": {
					context: {
						scope: f.current.task.scope,
						taskRevision: "r1",
						...f.config.correlation,
						qualification: "fixture",
					},
					parentEventId: `generic-call-${++sequence}`,
					spanId: sequence.toString(16).padStart(16, "0"),
				},
			},
		});
	async function connected() {
		const instance = new Client(
			{ name: "independent-qa", version: "1" },
			{ versionNegotiation: { mode: { pin: "2026-07-28" } } },
		);
		await instance.connect(
			new StdioClientTransport({
				command: process.execPath,
				args: [path.resolve("dist/index.js")],
				cwd: f.root,
				env,
				stderr: "pipe",
			}),
		);
		return instance;
	}
	const human = (args: string[]) =>
		spawnSync(process.execPath, [path.resolve("examples/review.mjs"), ...args], {
			env,
			encoding: "utf8",
			timeout: 15000,
		});
	try {
		client = await connected();
		const names = (await client.listTools()).tools.map((tool) => tool.name);
		assert.ok(names.includes("record_disposition") && names.includes("generate_quality_report"));
		assert.ok(!names.some((name) => /decide|approve/.test(name)));
		const read = await call("read_quality_inputs", { taskRef: ref });
		assert.equal(read.isError, false, JSON.stringify(read));
		assert.equal(
			(read.structuredContent as { analysis: { sourceArtifacts: unknown[] } }).analysis.sourceArtifacts.length,
			4,
		);
		const checked = await call("run_quality_tests", { taskRef: ref });
		assert.equal(checked.isError, false, JSON.stringify(checked));
		const report = await call("generate_quality_report", { taskRef: ref });
		const { analysis } = report.structuredContent as { analysis: { summary: { status: string }; resultRef: unknown } };
		assert.equal(analysis.summary.status, "FAIL");
		assert.deepEqual(
			(checked.structuredContent as { analysis: { resultRef: unknown } }).analysis.resultRef,
			analysis.resultRef,
		);
		const draft = await call("draft_disposition", { taskRef: ref, ...written(f.proposal), revision: "r1" });
		const product = (draft.structuredContent as { analysis: { work: Record<string, unknown>; disposition: unknown } })
			.analysis;
		const candidate = {
			work: product.work,
			disposition: product.disposition,
			context: {
				contractVersion: "0.1.0",
				kind: "context-manifest",
				id: "context.quality-assurance",
				revision: "r1",
				scope: f.current.task.scope,
				taskRevision: "r1",
				contextPolicy: f.config.review.policy.contextPolicy,
				selectedEvidence: product.work.evidence,
				workingArtifactRefs: [product.work.artifact],
				sharedKnowledge: [],
				assembledAt: new Date().toISOString(),
				retention: { policy: f.config.review.policy.retentionPolicy, expiresAt: f.config.review.policy.expiresAt },
				budget: { maxItems: 16, maxBytes: 100000, maxTokens: 16000 },
				blockers: [],
			},
			evaluations: [{ id: "eval.quality-assurance", revision: "r1", result: "fixture", failures: [] }],
		};
		const prepared = await call("prepare_review", { candidate, expectedHead: null });
		assert.equal(prepared.isError, false);
		const receipt = (prepared.structuredContent as { analysis: { reviewId: string; packetDigest: string } }).analysis;
		const previewFile = path.join(f.root, "human-preview.json");
		const inspected = human(["inspect", receipt.reviewId, previewFile]);
		assert.equal(inspected.status, 0, inspected.stderr);
		const preview = JSON.parse(await fs.readFile(previewFile, "utf8"));
		assert.equal(preview.packet.sources.length, 4);
		assert.ok(preview.packet.sources.some((source: { text: string }) => source.text.includes("expectedUnit")));
		const reasonFile = path.join(f.root, "review-reason.json");
		await fs.writeFile(reasonFile, JSON.stringify({ reason: "Name the person who confirmed the exception" }), {
			mode: 0o600,
		});
		const changed = human(["decide", receipt.reviewId, receipt.packetDigest, "request_changes", reasonFile]);
		assert.equal(changed.status, 0, changed.stderr);
		await client.close();
		client = await connected();
		const restored = await call("get_review_status", { reviewId: receipt.reviewId });
		assert.equal((restored.structuredContent as { analysis: { state: string } }).analysis.state, "changes-requested");
		const forged = await call("record_disposition", { ...receipt, grantId: "forged" });
		assert.equal(forged.isError, true);
		f.config.connectorConfiguration.grant.revoked = true;
		await f.write();
		const denied = await call("read_quality_inputs", { taskRef: ref });
		assert.equal(denied.isError, true);
	} finally {
		await client?.close();
		await f.close();
	}
});
