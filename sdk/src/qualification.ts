import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { type QualificationInput, ReviewError } from "./employee-review.js";
import { readPrivateJson } from "./private-json.js";
import { runVerifier } from "./verifier-process.js";

const settingsSchema = z
	.object({
		schemaVersion: z.literal("0.1.0"),
		pythonExecutable: z.string().min(1),
		evidenceDirectory: z.string().min(1),
		policyFile: z.string().min(1),
		codeRevision: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/),
		caseId: z.string().regex(/^[A-Za-z0-9._:-]{1,128}$/),
	})
	.strict();

/** Invoke only the maintained installed verifier; no shell, arbitrary module or model-selected path. */
export function createQualificationGuard(
	file: string,
	readConfig: (file: string) => Promise<unknown> = readPrivateJson,
) {
	return async (input: QualificationInput, signal?: AbortSignal): Promise<unknown> => {
		const settings = settingsSchema.parse(await readConfig(file));
		if (
			![settings.pythonExecutable, settings.evidenceDirectory, settings.policyFile].every(path.isAbsolute) ||
			!/^[a-f0-9]{64}$/.test(input.packetDigest)
		)
			throw new ReviewError("qualification_configuration");
		const directory = await fs.lstat(settings.evidenceDirectory);
		if (
			!directory.isDirectory() ||
			directory.isSymbolicLink() ||
			directory.mode & 0o077 ||
			(process.getuid && directory.uid !== process.getuid())
		)
			throw new ReviewError("qualification_configuration");
		const root = await fs.realpath(settings.evidenceDirectory);
		if (signal?.aborted) throw new ReviewError("cancelled");
		const request = JSON.stringify({ ...input, caseId: settings.caseId });
		if (Buffer.byteLength(request) > 8_388_608) throw new ReviewError("qualification_limit");
		return runVerifier(
			settings.pythonExecutable,
			[
				"-I",
				"-m",
				"shaleyeah_evaluations.qualification",
				"--bundle",
				path.join(root, `${input.packetDigest}.json`),
				"--policy",
				settings.policyFile,
				"--code-revision",
				settings.codeRevision,
				"--promotion-stdin",
			],
			{ name: "qualification", cwd: root, input: request, signal },
		);
	};
}
