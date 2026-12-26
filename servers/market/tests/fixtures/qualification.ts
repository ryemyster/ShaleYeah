import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { MarketScenarioService } from "../../src/market-service.js";

export const python = process.env.MARKET_TEST_PYTHON ?? path.resolve("../../agents/market-analyst/.venv/bin/python");
const script =
	process.env.MARKET_QUALIFICATION_SCRIPT ??
	path.resolve("../../agents/market-analyst/tests/eval/run_qualification.py");
const codeRevision = process.env.MARKET_TEST_CODE_REVISION ?? "a".repeat(40);

type Draft = Awaited<ReturnType<MarketScenarioService["draft"]>>;
type Reference = { id: string; version: string };

/** What the employee submits for a draft, with a context made just now. */
export function reviewCandidate(
	{ work, market }: Draft,
	policy: { contextPolicy: Reference; retentionPolicy: Reference; expiresAt: string },
) {
	return {
		work,
		market,
		context: {
			contractVersion: "0.1.0",
			kind: "context-manifest",
			id: "context.market-analyst",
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
		evaluations: [{ id: "eval.market-analyst", revision: "r1", result: "fixture", failures: [] }],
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
