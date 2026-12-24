import { constants } from "node:fs";
import fs from "node:fs/promises";
import { z } from "zod";
import { type AutonomyOptions, ReviewError } from "./employee-review.js";
import { readPrivateJson } from "./private-json.js";
import { createScorecardGate } from "./scorecard-gate.js";

/** The part of a server's private configuration that lets the owner's policies approve private work
 * (ADR 0005). It is optional everywhere. Without it, a person approves everything. */
export const autonomyConfigSchema = z
	.object({
		ownerIds: z.array(z.string().min(1).max(128)).min(1).max(16),
		stopFile: z.string().min(1),
		scorecardConfigFile: z.string().min(1).optional(),
		notifyFile: z.string().min(1).optional(),
	})
	.strict();
export type AutonomyConfig = z.infer<typeof autonomyConfigSchema>;

async function appendPrivate(file: string, value: object) {
	const flags = constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW;
	const handle = await fs.open(file, flags, 0o600);
	try {
		const stat = await handle.stat();
		if (!stat.isFile() || stat.mode & 0o077) throw new ReviewError("notification_unavailable");
		await handle.writeFile(`${JSON.stringify(value)}\n`);
		await handle.sync();
	} finally {
		await handle.close();
	}
}

/** The local files behind an owner's policies. Each one is read when it is needed. */
export function createAutonomyOptions(
	config: AutonomyConfig | undefined,
	ownerIds: AutonomyOptions["ownerIds"],
): AutonomyOptions | undefined {
	if (!config) return undefined;
	const { stopFile, scorecardConfigFile, notifyFile } = config;
	return {
		ownerIds,
		stop: () => readPrivateJson(stopFile),
		scorecard: scorecardConfigFile ? createScorecardGate(scorecardConfigFile) : undefined,
		notify: notifyFile
			? (approval) => appendPrivate(notifyFile, { at: new Date().toISOString(), ...approval })
			: undefined,
	};
}
