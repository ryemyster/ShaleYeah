import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { SourcePrincipal } from "@shaleyeah/connectors";
import type { QAService } from "../../src/qa-service.js";
import { type QAFixture, ref } from "./qa.js";

/** Run the rules, and propose what the fixture proposes about the result. */
export async function checkedDraft(
	service: QAService,
	proposal: QAFixture["proposal"],
	who: SourcePrincipal,
	{ taskId = ref.id, revision = "r1" } = {},
) {
	const taskRef = { ...ref, id: taskId };
	await service.run(taskRef, who);
	return service.draft(taskRef, proposal, revision, who);
}
export const python = process.env.QA_TEST_PYTHON ?? path.resolve("../../agents/quality-assurance/.venv/bin/python");
const script =
	process.env.QA_QUALIFICATION_SCRIPT ?? path.resolve("../../agents/quality-assurance/tests/eval/run_fixture_evals.py");
const codeRevision = process.env.QA_TEST_CODE_REVISION ?? "a".repeat(40);

type Draft = Awaited<ReturnType<QAService["draft"]>>;
type Reference = { id: string; version: string };

/** What the employee submits for a draft, with a context made just now. */
export function reviewCandidate(
	{ work, disposition }: Draft,
	policy: { contextPolicy: Reference; retentionPolicy: Reference; expiresAt: string },
) {
	return {
		work,
		disposition,
		context: {
			contractVersion: "0.1.0",
			kind: "context-manifest",
			id: "context.quality-assurance",
			revision: work.artifact.revision,
			scope: work.scope,
			taskRevision: work.taskRevision,
			contextPolicy: policy.contextPolicy,
			selectedEvidence: work.evidence,
			workingArtifactRefs: [work.artifact],
			sharedKnowledge: [],
			assembledAt: new Date().toISOString(),
			retention: { policy: policy.retentionPolicy, expiresAt: policy.expiresAt },
			budget: { maxItems: 16, maxBytes: 100000, maxTokens: 16000 },
			blockers: [],
		},
		evaluations: [{ id: "eval.quality-assurance", revision: "r2", result: "fixture", failures: [] }],
	};
}

/** Run the installed evaluation for one exact packet, and point the server's qualification at it. */
export async function qualifyPacket(
	root: string,
	{ packetFile, draft, settingsFile }: { packetFile: string; draft: Draft; settingsFile: string },
) {
	const observed = path.join(root, "observed.json");
	const output = path.join(root, "decision.json");
	const evidenceDirectory = path.join(root, "evidence");
	await fs.writeFile(observed, JSON.stringify(draft), { mode: 0o600 });
	const args = ["-I", script, "--packet", packetFile, "--observed", observed, "--output", output];
	args.push("--evidence-directory", evidenceDirectory, "--code-revision", codeRevision);
	await promisify(execFile)(python, args, { timeout: 30000 });
	const settings = {
		schemaVersion: "0.1.0",
		pythonExecutable: python,
		evidenceDirectory,
		policyFile: path.join(evidenceDirectory, "policy.json"),
		codeRevision,
		caseId: "control_observed_pass",
	};
	await fs.writeFile(settingsFile, JSON.stringify(settings), { mode: 0o600 });
	return { decision: JSON.parse(await fs.readFile(output, "utf8")), evidenceDirectory };
}
