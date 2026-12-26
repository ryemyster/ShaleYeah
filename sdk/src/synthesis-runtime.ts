import { type CredentialResolver, credentialResolverFromConfig, modelCredentialResolver } from "./credentials.js";
import type { MCPExecutionContext } from "./mcp-http-access.js";
import {
	createFileModelCredentialResolver,
	createModelRuntime,
	type ModelMetadata,
	ModelProviderError,
	type ModelRuntime,
	readPrivateReferenceModelConfig,
} from "./model-provider.js";

/** The model that a server may use for its own notes, from the host's private files. Without a resolver
 * the profile's key must be a private file. */
export async function loadSynthesisRuntime(modelFile: string, credentials?: CredentialResolver): Promise<ModelRuntime> {
	const { synthesis } = await readPrivateReferenceModelConfig(modelFile);
	const resolveCredential = credentials
		? modelCredentialResolver(synthesis.owner, credentials)
		: createFileModelCredentialResolver(synthesis.owner);
	return createModelRuntime(synthesis, { resolveCredential });
}

/** Read `PREFIX_MODEL_CONFIG_FILE` and `PREFIX_CREDENTIAL_CONFIG_FILE`. Both are optional. */
export async function loadHostModels(prefix: string, env: NodeJS.ProcessEnv = process.env) {
	const [modelFile, credentialFile] = [env[`${prefix}_MODEL_CONFIG_FILE`], env[`${prefix}_CREDENTIAL_CONFIG_FILE`]];
	const credentials = credentialFile ? await credentialResolverFromConfig(credentialFile) : undefined;
	const modelRuntime = modelFile ? await loadSynthesisRuntime(modelFile, credentials) : undefined;
	return { credentials, modelRuntime };
}

/** A model runs only for the employee that its profile names. */
export function verifyModelOwner(runtime: ModelRuntime | undefined, context?: MCPExecutionContext): void {
	if (!runtime) throw new ModelProviderError("configuration");
	const owner = runtime.publicProfile().owner;
	if (
		context &&
		(owner.customerId !== context.principal.customerId || owner.employeeId !== context.principal.employeeId)
	)
		throw new ModelProviderError("owner");
}

/** What a model wrote for the reviewer, or why there is nothing. */
export type ReviewerNote =
	| { status: "not_requested"; reviewStatus: "unreviewed" }
	| { status: "unavailable"; reason: string; reviewStatus: "unreviewed" }
	| { status: "available"; text: string; reviewStatus: "unreviewed"; modelMetadata: ModelMetadata };

export const noNoteRequested = { status: "not_requested", reviewStatus: "unreviewed" } as const;
export const noNote = (reason: string) => ({ status: "unavailable", reason, reviewStatus: "unreviewed" }) as const;

/** Employees wait 30 seconds for a tool unless their operator says otherwise. The note may not use all of it. */
export const NOTE_LIMIT_MS = 20_000;

/** An optional note about a finished calculation. It never changes a number, and its absence never blocks
 * one. Send computed values, never raw sources. */
export async function writeReviewerNote(
	runtime: ModelRuntime | undefined,
	request: { system: string; prompt: string; signal?: AbortSignal },
	limitMs = NOTE_LIMIT_MS,
): Promise<ReviewerNote> {
	if (!runtime) return noNote("not_configured");
	const limit = AbortSignal.timeout(limitMs);
	const caller = request.signal;
	try {
		const { output, metadata } = await (runtime.fork?.() ?? runtime).generate({
			...request,
			signal: caller ? AbortSignal.any([caller, limit]) : limit,
			schema: {
				type: "object",
				properties: { note: { type: "string", minLength: 1, maxLength: 4000 } },
				required: ["note"],
				additionalProperties: false,
			},
		});
		// The runtime has checked the answer against this schema.
		return { status: "available", text: String(output.note), reviewStatus: "unreviewed", modelMetadata: metadata };
	} catch (error) {
		const code = error instanceof ModelProviderError ? error.code : "provider";
		if (caller?.aborted) throw error;
		if (limit.aborted) return noNote("too_slow");
		return noNote(code === "output" ? "invalid_output" : "provider_unavailable");
	}
}
