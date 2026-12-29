import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { InvestmentPacketService } from "../../src/investment-service.js";

export const python =
	process.env.DECISION_TEST_PYTHON ?? path.resolve("../../agents/investment-chair/.venv/bin/python");
const script =
	process.env.DECISION_QUALIFICATION_SCRIPT ??
	path.resolve("../../agents/investment-chair/tests/eval/run_fixture_evals.py");
const codeRevision = process.env.DECISION_TEST_CODE_REVISION ?? "a".repeat(40);

type Draft = Awaited<ReturnType<InvestmentPacketService["draft"]>>;
type Reference = { id: string; version: string };

/** What the employee submits for a draft, with a context made just now. */
export function reviewCandidate(
	{ work, investment }: Draft,
	policy: { contextPolicy: Reference; retentionPolicy: Reference; expiresAt: string },
) {
	return {
		work,
		investment,
		context: {
			contractVersion: "0.1.0",
			kind: "context-manifest",
			id: "context.investment-chair",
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
		evaluations: [{ id: "eval.investment-chair", revision: "r2", result: "fixture", failures: [] }],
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
		caseId: "control_base",
	};
	await fs.writeFile(settingsFile, JSON.stringify(settings), { mode: 0o600 });
	return { decision: JSON.parse(await fs.readFile(output, "utf8")), evidenceDirectory };
}
