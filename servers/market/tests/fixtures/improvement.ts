import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const STEP = "../../agents/market-analyst/tests/fixtures/improvement-step.py";

/** Let the reviewer keep what these reviews taught, and ask the employee in later tasks. */
export async function improvementStep(python: string, root: string, settings: Record<string, unknown>) {
	const folder = path.join(root, "improvement");
	await fs.mkdir(folder, { mode: 0o700 });
	const file = path.join(folder, "settings.json");
	await fs.writeFile(file, JSON.stringify({ root: folder, ...settings }), { mode: 0o600 });
	const step = process.env.MARKET_IMPROVEMENT_STEP ?? path.resolve(STEP);
	const { stdout } = await promisify(execFile)(python, ["-I", step, file], { timeout: 120_000 });
	return JSON.parse(stdout) as Record<string, string>;
}
