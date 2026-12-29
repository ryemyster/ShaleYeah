import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { ResearchPacketService } from "../../src/research-service.js";

export const python =
	process.env.RESEARCH_TEST_PYTHON ?? path.resolve("../../agents/research-analyst/.venv/bin/python");
const script =
	process.env.RESEARCH_QUALIFICATION_SCRIPT ??
	path.resolve("../../agents/research-analyst/tests/eval/run_fixture_evals.py");
const codeRevision = process.env.RESEARCH_TEST_CODE_REVISION ?? "a".repeat(40);

type Draft = Awaited<ReturnType<ResearchPacketService["draft"]>>;
type Reference = { id: string; version: string };

/** What the employee submits for a draft, with a context made just now. */
export function reviewCandidate(
	{ work, research }: Draft,
	policy: { contextPolicy: Reference; retentionPolicy: Reference; expiresAt: string },
) {
	return {
		work,
		research,
		context: {
			contractVersion: "0.1.0",
			kind: "context-manifest",
			id: "context.research-analyst",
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
		evaluations: [{ id: "eval.research-analyst", revision: "r2", result: "fixture", failures: [] }],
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
		caseId: "control_market",
	};
	await fs.writeFile(settingsFile, JSON.stringify(settings), { mode: 0o600 });
	return { decision: JSON.parse(await fs.readFile(output, "utf8")), evidenceDirectory };
}
