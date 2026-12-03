import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { loadQABinding } from "../src/configuration.js";
import { QAServer } from "../src/server.js";
import { fixture } from "./fixtures/disposition-fixture.js";

test("own native Gemini/Anthropic employee reads actual protected FAIL, resumes source-backed context and rejects revoked source", async () => {
	const f = await fixture(true),
		token = randomBytes(32).toString("hex");
	const transport = process.env.QA_TEST_TRANSPORT ?? "baseline";
	assert.ok(["baseline", "http"].includes(transport), "Unknown qualification transport");
	let httpPeer:
		| { endpoint: string; restart(): Promise<void>; finish(): Promise<void>; close(): Promise<void> }
		| undefined;
	const before = process.env.PORT;
	process.env.PORT = "0";
	const server = new QAServer({
		service: f.service,
		reviewWorkflow: f.workflow,
		localPrincipal: f.requester,
		dataPath: path.join(f.directory, "transport"),
		http: {
			access: {
				mode: "local",
				principal: f.requester,
				accessToken: token,
				bindHost: "127.0.0.1",
				allowedHosts: ["127.0.0.1"],
				allowedOrigins: [],
				policy: {
					id: "access.qa",
					version: "r1",
					connectionScopes: ["qa:read"],
					resourceScopes: {},
					toolScopes: {
						get_qa_status: ["qa:read"],
						run_quality_tests: ["qa:run"],
						generate_quality_report: ["qa:report"],
						triage_quality_result: ["qa:report"],
						get_context_source_metadata: ["qa:report"],
						draft_disposition: ["qa:review"],
						prepare_review: ["qa:review"],
						get_review_status: ["qa:review"],
						record_disposition: ["qa:disposition"],
					},
				},
				audit: async () => {},
			},
		},
	});
	if (before === undefined) delete process.env.PORT;
	else process.env.PORT = before;
	try {
		if (transport === "baseline") await server.initialize();
		const tokenFile = path.join(f.directory, "token");
		writeFileSync(tokenFile, token, { mode: 0o600 });
		const bindingFile = path.join(f.directory, "qa.json"),
			qualificationFile = path.join(f.directory, "qualification-settings.json");
		const configuration = {
			version: "0.1.0",
			sourceAuthority: "operator-attested-export",
			qualification: "fixture",
			correlation: { runId: "qa.installed-http", traceId: "a".repeat(32) },
			directory: path.dirname(f.directory),
			auditFile: path.join(path.dirname(f.directory), "source-audit.jsonl"),
			task: f.task,
			profile: f.profile,
			grant: f.grant,
			sources: [
				{
					snapshot: {
						...f.source.snapshot,
						bytes: undefined,
						bytesBase64: Buffer.from(f.source.snapshot.bytes).toString("base64"),
					},
					grant: f.source.grant,
				},
			],
			localOperator: { uid: process.getuid!(), subjectId: f.requester.subjectId },
			sensitiveFiles: [tokenFile],
			review: {
				policy: f.policy,
				dispositionPolicy: f.dispositionPolicy,
				localReviewer: { uid: process.getuid!(), subjectId: f.reviewer.subjectId },
				qualificationConfigFile: qualificationFile,
			},
		};
		const writeBinding = () => writeFileSync(bindingFile, JSON.stringify(configuration), { mode: 0o600 });
		if (transport === "http") {
			writeBinding();
			const binding = await loadQABinding(bindingFile);
			binding.close();
			const module = process.env.QUALIFICATION_HTTP_PEER_MODULE;
			assert.ok(module && path.isAbsolute(module), "Supply the exported qualification HTTP fixture");
			const { startHttpPeer } = await import(pathToFileURL(module).href);
			httpPeer = await startHttpPeer({
				unit: "qa",
				launcher: process.env.QA_TEST_HTTP_LAUNCHER ?? path.resolve("examples/local-http.mjs"),
				configurationEnv: "QA_HTTP_CONFIG_FILE",
				bindingKey: "qaConfigFile",
				bindingFile,
				root: f.directory,
				tokenFile,
				task: f.task,
				correlation: configuration.correlation,
				observationFile: process.env.QA_TEST_HTTP_OBSERVATION ?? path.join(f.directory, "http-observed.json"),
			});
		}
		const sourceArtifact = {
			kind: "source-artifact",
			contractVersion: "0.2.0",
			scope: f.task.scope,
			taskRevision: f.task.revision,
			connectorRef: { id: "connector.qa", revision: "r1" },
			adapterRef: { id: "operator-file", version: "0.1.0" },
			sourceKind: "operator-file",
			evidence: f.source.snapshot.evidence,
			artifact: f.ref,
			retrievedAt: new Date().toISOString(),
			format: "json",
			parserRef: { id: "normalized-qa-data", version: "0.1.0" },
			jurisdiction: "US-TX",
			units: [],
			byteLength: f.source.snapshot.bytes.length,
			accessNotes: "Fixture only",
			licenseNotes: "Authored fixture",
			revisionOrigin: "operator-declared",
		};
		let expectedHead: string | null = null;
		for (const provider of ["gemini", "anthropic"]) {
			const input = path.join(f.directory, `${provider}.json`),
				output = path.join(f.directory, `${provider}-out.json`);
			const settings = {
				task: f.task,
				sourceArtifact,
				candidate: f.candidate(),
				subjectId: f.requester.subjectId,
				provider,
				tokenFile,
				contextDirectory: path.join(f.directory, `${provider}-context`),
				contextPolicy: f.policy.contextPolicy,
				retentionPolicy: f.policy.retentionPolicy,
				expiresAt: f.policy.expiresAt,
				resultRef: f.report.resultRef,
				expectedHead,
			};
			writeFileSync(input, JSON.stringify(settings), { mode: 0o600 });
			const execute = () =>
				promisify(execFile)(
					process.env.QA_TEST_PYTHON ?? path.resolve("../../agents/quality-assurance/.venv/bin/python"),
					[
						"-I",
						process.env.QA_CONTEXT_STEP ??
							path.resolve("../../agents/quality-assurance/tests/fixtures/context-step.py"),
						input,
						output,
						httpPeer?.endpoint ?? `http://127.0.0.1:${server.httpPort()}/mcp`,
					],
				);
			await execute();
			const actual = JSON.parse(readFileSync(output, "utf8"));
			assert.deepEqual(actual.work, settings.candidate.work);
			assert.equal(actual.pending.state, "awaiting-review");
			expectedHead = actual.pending.packetDigest;
			assert.equal(actual.observedStatus, "FAIL");
			assert.equal(actual.context.selectedEvidence.length, 1);
			assert.ok(!JSON.stringify(actual).includes(token));
			await httpPeer?.restart();
			if (httpPeer) {
				const human = (args: string[]) =>
					promisify(execFile)(process.execPath, ["examples/review.mjs", ...args], {
						env: { PATH: process.env.PATH ?? "", QA_CONFIG_FILE: bindingFile },
						timeout: 30000,
					});
				const packet = path.join(f.directory, `${provider}-packet.json`),
					evidence = path.join(f.directory, `${provider}-evidence`),
					reason = path.join(f.directory, `${provider}-reason.json`);
				await human(["inspect", actual.pending.reviewId, packet]);
				const python = process.env.QA_TEST_PYTHON ?? path.resolve("../../agents/quality-assurance/.venv/bin/python");
				const code = process.env.QA_TEST_CODE_REVISION ?? "a".repeat(40);
				await promisify(execFile)(
					python,
					[
						"-I",
						process.env.QA_QUALIFICATION_SCRIPT ??
							path.resolve("../../agents/quality-assurance/tests/eval/run_fixture_evals.py"),
						"--packet",
						packet,
						"--evidence-directory",
						evidence,
						"--output",
						path.join(f.directory, `${provider}-qualification.json`),
						"--code-revision",
						code,
					],
					{ timeout: 30000 },
				);
				writeFileSync(
					qualificationFile,
					JSON.stringify({
						schemaVersion: "0.1.0",
						pythonExecutable: python,
						evidenceDirectory: evidence,
						policyFile: path.join(evidence, "policy.json"),
						codeRevision: code,
						caseId: "control_observed_pass",
					}),
					{ mode: 0o600 },
				);
				writeFileSync(
					reason,
					JSON.stringify({ reason: "Reviewed exact bounded exception; original FAIL remains failed" }),
					{ mode: 0o600 },
				);
				assert.equal(
					JSON.parse(
						(await human(["decide", actual.pending.reviewId, actual.pending.packetDigest, "approve", reason])).stdout,
					).state,
					"approved",
				);
			} else
				await f.workflow.decide(
					actual.pending.reviewId,
					actual.pending.packetDigest,
					"approve",
					"Reviewed bounded fixture exception; original FAIL remains",
					f.reviewer,
				);
			const completedOutput = path.join(f.directory, `${provider}-completed.json`);
			writeFileSync(input, JSON.stringify({ ...settings, mode: "resume", reviewId: actual.pending.reviewId }), {
				mode: 0o600,
			});
			await httpPeer?.restart();
			await promisify(execFile)(
				process.env.QA_TEST_PYTHON ?? path.resolve("../../agents/quality-assurance/.venv/bin/python"),
				[
					"-I",
					process.env.QA_CONTEXT_STEP ?? path.resolve("../../agents/quality-assurance/tests/fixtures/context-step.py"),
					input,
					completedOutput,
					httpPeer?.endpoint ?? `http://127.0.0.1:${server.httpPort()}/mcp`,
				],
			);
			const completed = JSON.parse(readFileSync(completedOutput, "utf8"));
			assert.equal(completed.state, "completed");
			assert.equal(completed.outcome.stored, true);
			assert.equal(f.workflow.findingCount(), provider === "gemini" ? 1 : 2);
			assert.equal((await f.service.report(f.report.resultRef, f.principal)).summary.status, "FAIL");
			f.source.grant.current = false;
			if (httpPeer) writeBinding();
			writeFileSync(input, JSON.stringify({ ...settings, mode: "revoked" }));
			await execute();
			f.source.grant.current = true;
			if (httpPeer) {
				writeBinding();
				await httpPeer.restart();
			}
		}
		await httpPeer?.finish();
	} finally {
		await httpPeer?.close();
		await server.stop();
		f.close();
	}
});
