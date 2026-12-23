import path from "node:path";
import { z } from "zod";
import { type AutonomyOptions, ReviewError } from "./employee-review.js";
import { readPrivateJson } from "./private-json.js";
import { runVerifier } from "./verifier-process.js";

const settingsSchema = z
	.object({
		version: z.literal("0.1.0"),
		pythonExecutable: z.string().min(1),
		storeDirectory: z.string().min(1),
		customerId: z.string().min(1).max(128),
		runsFile: z.string().min(1),
		policyFile: z.string().min(1),
	})
	.strict();

/** Ask the installed scorecard gate about the model and skills that made one piece of work. */
export function createScorecardGate(file: string): NonNullable<AutonomyOptions["scorecard"]> {
	return async ({ contextRef }, signal) => {
		const settings = settingsSchema.parse(await readPrivateJson(file));
		const { pythonExecutable, storeDirectory, runsFile, policyFile } = settings;
		if (![pythonExecutable, storeDirectory, runsFile, policyFile].every(path.isAbsolute))
			throw new ReviewError("scorecard_configuration");
		const args = ["-I", "-m", "shaleyeah_employee.scorecards", "--store", storeDirectory];
		args.push("--customer", settings.customerId, "gate-work", "--runs", runsFile, "--policy", policyFile);
		// `=` keeps an ID that starts with a dash from being read as another option.
		args.push(`--context=${contextRef.id}`, `--context-revision=${contextRef.revision}`);
		return runVerifier(pythonExecutable, args, { name: "scorecard", cwd: storeDirectory, signal });
	};
}
