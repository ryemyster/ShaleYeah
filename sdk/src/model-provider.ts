/**
 * The server-side model runtime: one trusted profile, one bounded request at a time.
 *
 * `model-profiles.ts` decides which model may be used, `model-adapters.ts` talks to it, and
 * this file resolves the credential, enforces budgets and checks input and output. It never
 * reads a key from the environment or switches to another model.
 */
import { constants } from "node:fs";
import fs from "node:fs/promises";
import { z } from "zod";
import { type AdapterResult, modelFamily } from "./model-adapters.js";
import {
	type ModelOwner,
	type ModelProfile,
	type ModelProfileV2,
	ModelProviderError,
	ownerSchema,
	parseModelProfile,
	parseReferenceModelConfig,
	type ReferenceModelConfig,
} from "./model-profiles.js";

export {
	type ModelOwner,
	type ModelProfile,
	ModelProviderError,
	parseModelProfile,
	parseReferenceModelConfig,
	type ReferenceModelConfig,
};

export function createFileModelCredentialResolver(boundOwner: ModelOwner): ModelRuntimeOptions["resolveCredential"] {
	const owner = ownerSchema.parse(boundOwner);
	return async (caller, reference, purpose) => {
		if (
			caller.customerId !== owner.customerId ||
			caller.employeeId !== owner.employeeId ||
			!["agent", "synthesis", "judge"].includes(purpose)
		)
			throw new ModelProviderError("owner");
		try {
			if (!reference.startsWith("file:/")) throw new Error();
			return (await readOwnedPrivateText(reference.slice(5), 4096)).trim();
		} catch {
			throw new ModelProviderError("credential");
		}
	};
}

async function readOwnedPrivateText(file: string, maximum: number): Promise<string> {
	if (!constants.O_NOFOLLOW) throw new Error();
	const handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	try {
		const info = await handle.stat();
		if (!info.isFile() || (info.mode & 0o077) !== 0 || (process.getuid && info.uid !== process.getuid()))
			throw new Error();
		const bytes = Buffer.alloc(maximum + 1);
		let total = 0;
		while (total < bytes.length) {
			const { bytesRead } = await handle.read(bytes, total, bytes.length - total, total);
			if (!bytesRead) break;
			total += bytesRead;
		}
		if (total > maximum) throw new Error();
		return bytes.subarray(0, total).toString("utf8");
	} finally {
		await handle.close();
	}
}

export async function readPrivateReferenceModelConfig(file: string): Promise<ReferenceModelConfig> {
	try {
		return parseReferenceModelConfig(JSON.parse(await readOwnedPrivateText(file, 65_536)));
	} catch {
		throw new ModelProviderError("configuration");
	}
}

export interface ModelInput {
	prompt: string;
	system?: string;
	schema: Record<string, unknown>;
	signal?: AbortSignal;
}
export interface ModelMetadata {
	provider: ModelProfile["provider"];
	model: string;
	modelRevision: string;
	revision: string;
	adapterRevision: string;
	reportedModelRevision?: string;
	/** Where inference ran; profile 0.1.0 does not record it. */
	residency?: ModelProfileV2["residency"];
}
export interface ModelResult {
	output: Record<string, unknown>;
	metadata: ModelMetadata;
}
/** Neither the credential reference nor the operator's certificate paths are public. */
export type PublicModelProfile = Omit<ModelProfile, "credentialRef" | "trust">;
export interface ModelRuntime {
	publicProfile(): PublicModelProfile;
	generate(input: ModelInput, caller?: ModelOwner): Promise<ModelResult>;
	/** A fresh bounded task budget, with the same private trusted binding. */
	fork?(): ModelRuntime;
}
export interface ModelRuntimeOptions {
	resolveCredential: (owner: ModelOwner, reference: string, purpose: ModelProfile["purpose"]) => Promise<string>;
	adapter?: (
		profile: ModelProfile,
		credential: string,
		input: ModelInput,
		signal: AbortSignal,
	) => Promise<AdapterResult>;
	fetch?: typeof globalThis.fetch;
}

/** Transport injection supports offline conformance without global patches. */
export async function nativeModelAdapter(
	profile: ModelProfile,
	key: string | null,
	input: ModelInput,
	signal: AbortSignal,
	transport = globalThis.fetch,
): Promise<AdapterResult> {
	return modelFamily(profile).adapter(profile, key, input, signal, transport);
}

function outputValidator(input: ModelInput, limits: ModelProfile["limits"]): z.ZodType {
	const length = typeof input.prompt === "string" ? input.prompt.length + (input.system?.length ?? 0) : Infinity;
	if (length > limits.maxInputChars) throw new ModelProviderError("input");
	try {
		return z.fromJSONSchema(input.schema);
	} catch {
		throw new ModelProviderError("input");
	}
}

function parseOutput(result: AdapterResult, validator: z.ZodType): Record<string, unknown> {
	const parsed = validator.safeParse(result.output);
	if (!parsed.success || !parsed.data || typeof parsed.data !== "object" || Array.isArray(parsed.data))
		throw new ModelProviderError("output");
	return parsed.data as Record<string, unknown>;
}

async function resolveKey(profile: ModelProfile, options: ModelRuntimeOptions): Promise<string | null> {
	if (profile.credentialRef === null) return null;
	const key = await options
		.resolveCredential(structuredClone(profile.owner), profile.credentialRef, profile.purpose)
		.catch(() => undefined);
	if (typeof key !== "string" || key.length < 8 || key.length > 4096 || /\s/.test(key))
		throw new ModelProviderError("credential");
	return key;
}

/** Settles with the work, or as soon as the caller cancels or the time limit passes. */
async function withinDeadline<T>(
	timeoutMs: number,
	caller: AbortSignal | undefined,
	work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
	if (caller?.aborted) throw new ModelProviderError("cancelled");
	const controller = new AbortController();
	let reject: (error: Error) => void = () => {};
	const stopped = new Promise<never>((_resolve, rejectStopped) => {
		reject = rejectStopped;
	});
	const stop = (code: "cancelled" | "timeout") => {
		controller.abort();
		reject(new ModelProviderError(code));
	};
	const cancel = () => stop("cancelled");
	caller?.addEventListener("abort", cancel, { once: true });
	const timer = setTimeout(() => stop("timeout"), timeoutMs);
	try {
		return await Promise.race([stopped, work(controller.signal)]);
	} catch (error) {
		if (error instanceof ModelProviderError) throw error;
		throw new ModelProviderError("provider");
	} finally {
		clearTimeout(timer);
		caller?.removeEventListener("abort", cancel);
	}
}

/** Create one private model binding per task; no environment credential or vendor fallback. */
export function createModelRuntime(value: ModelProfile, options: ModelRuntimeOptions): ModelRuntime {
	const profile = parseModelProfile(value);
	const family = modelFamily(profile);
	let requests = 0;

	function authorize(caller: ModelOwner): void {
		if (caller.customerId !== profile.owner.customerId || caller.employeeId !== profile.owner.employeeId)
			throw new ModelProviderError("owner");
		// Claude returns structured results through a tool call.
		if (!profile.capabilities.structuredOutput || (profile.provider === "anthropic" && !profile.capabilities.toolUse))
			throw new ModelProviderError("capability");
		if (requests >= profile.limits.maxRequests) throw new ModelProviderError("budget");
	}

	async function request(input: ModelInput, validator: z.ZodType, signal: AbortSignal): Promise<ModelResult> {
		const key = await resolveKey(profile, options);
		if (signal.aborted) throw new ModelProviderError("cancelled");
		const secrets = [key, profile.credentialRef].filter((secret) => secret !== null);
		const leaks = (text: string) => secrets.some((secret) => text.includes(secret));
		if (leaks(JSON.stringify(input))) throw new ModelProviderError("input");
		const result = options.adapter
			? await options.adapter(structuredClone(profile), key ?? "", input, signal)
			: await nativeModelAdapter(profile, key, input, signal, options.fetch);
		const serialized = JSON.stringify(result);
		if (!serialized || leaks(serialized) || serialized.length > profile.limits.maxOutputTokens * 64)
			throw new ModelProviderError("output");
		return {
			output: parseOutput(result, validator),
			metadata: {
				provider: profile.provider,
				model: profile.model,
				modelRevision: profile.modelRevision,
				revision: profile.revision,
				adapterRevision: family.revision,
				reportedModelRevision: result.reportedModelRevision,
				...(profile.version === "0.2.0" ? { residency: profile.residency } : {}),
			},
		};
	}

	return {
		publicProfile() {
			const { credentialRef: _reference, ...settings } = structuredClone(profile);
			if ("trust" in settings) {
				const { trust: _trust, ...shown } = settings;
				return shown;
			}
			return settings;
		},
		fork: () => createModelRuntime(profile, options),
		async generate(input, caller = profile.owner) {
			authorize(caller);
			const validator = outputValidator(input, profile.limits);
			if (input.signal?.aborted) throw new ModelProviderError("cancelled");
			requests++;
			return withinDeadline(profile.limits.timeoutMs, input.signal, (signal) => request(input, validator, signal));
		},
	};
}
