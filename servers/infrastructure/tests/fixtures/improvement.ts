import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const STEP = "../../agents/infrastructure-planner/tests/fixtures/improvement-step.py";

/** Let the reviewer keep what these reviews taught, and ask the employee in later tasks. */
export async function improvementStep(python: string, root: string, settings: Record<string, unknown>) {
	const folder = path.join(root, "improvement");
	await fs.mkdir(folder, { mode: 0o700 });
	const file = path.join(folder, "settings.json");
	await fs.writeFile(file, JSON.stringify({ root: folder, ...settings }), { mode: 0o600 });
	const step = process.env.INFRASTRUCTURE_IMPROVEMENT_STEP ?? path.resolve(STEP);
	const { stdout } = await promisify(execFile)(python, ["-I", step, file], { timeout: 120_000 });
	return JSON.parse(stdout) as Record<string, string>;
}

/** The numbers show the format. They are no recommendation. */
export async function scorecardPolicy(root: string) {
	const file = path.join(root, "scorecard-policy.json");
	const limits = {
		approvalRate: { bound: 0.8, mayWorsenBy: 0.1 },
		meanRework: { bound: null, mayWorsenBy: 0.5 },
	};
	const policy = {
		version: "0.1.0",
		kind: "scorecard-policy",
		id: "policy.infrastructure-planner-scorecard",
		revision: "r1",
	};
	const window = { windowDays: 90, minDecisions: 20, maxUnattributedShare: 0.05, judgeShare: 0 };
	await fs.writeFile(file, JSON.stringify({ ...policy, ...window, limits }), { mode: 0o600 });
	return file;
}
