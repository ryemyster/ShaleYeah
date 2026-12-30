import { type FetchedSource, SourceAccessError, type SourcePrincipal } from "@shaleyeah/connectors";
import { type MCPExecutionContext, ModelProviderError, ServerFactory } from "@shaleyeah/sdk";
import { GeologyError, type GeologyService } from "./geology-service.js";
import { LASInputError } from "./tools/las-parse.js";

export interface SourceBinding {
	service?: GeologyService;
	/** Who runs a local stdio server. Over HTTP it is always the caller who signed in. */
	localPrincipal?: SourcePrincipal;
}

const inputFailure = ({ message, code, line }: LASInputError) => ({
	success: false,
	error: message,
	inputError: { code, ...(line === undefined ? {} : { line }) },
	error_type: "permanent",
});

/** The source is permitted and readable, but another tool reads it. A bare code made a model give up. */
export class OtherToolError extends SourceAccessError {
	constructor(why: string) {
		super("unsupported_capability");
		this.message = why;
	}
}

/** What the caller can do about a refusal. Everything else is permanent. */
const ERROR_TYPES: Record<string, string> = {
	access_denied: "auth_required",
	authority_denied: "auth_required",
	scope_mismatch: "auth_required",
	source_unavailable: "retryable",
	unknown_source: "user_action",
};

export async function withSourceErrors<T>(run: () => Promise<T>) {
	try {
		return await run();
	} catch (error) {
		if (error instanceof LASInputError) return inputFailure(error);
		if (!(error instanceof SourceAccessError || error instanceof GeologyError)) throw error;
		return {
			success: false,
			error: error.message,
			sourceError: { code: error.code },
			error_type: ERROR_TYPES[error.code] ?? "permanent",
		};
	}
}

const DAY_MS = 86_400_000;
/** How old the source was when it was read. Models that had only the date worked it out wrong. */
export function sourceDate({ evidence: { asOf }, retrievedAt }: FetchedSource["artifact"]) {
	const ageInDays = Math.floor((Date.parse(retrievedAt) - Date.parse(asOf)) / DAY_MS);
	return { asOf: asOf.slice(0, 10), ageInDays };
}

/** An analysis names the source that it rests on, also when the source turns out to be unusable. */
async function withSource<T extends object>(sourceArtifact: FetchedSource["artifact"], analyze: () => Promise<T>) {
	try {
		return { ...(await analyze()), sourceDate: sourceDate(sourceArtifact), sourceArtifact };
	} catch (error) {
		if (error instanceof LASInputError) return { ...inputFailure(error), sourceArtifact };
		if (error instanceof ModelProviderError) throw error;
		throw new SourceAccessError("source_unavailable");
	}
}

/** The service and who asks, or a refusal. */
export function authorized({ service, localPrincipal }: SourceBinding, context?: MCPExecutionContext) {
	const principal = context?.principal ?? localPrincipal;
	if (!service || !principal) throw new SourceAccessError("access_denied");
	return { service, principal };
}

export function createSourceAnalysisTool(
	options: SourceBinding,
	beforeQuery?: (name: string, context?: MCPExecutionContext) => void,
): typeof ServerFactory.createAnalysisTool {
	return (name, description, schema, analyze, toolOptions) =>
		ServerFactory.createAnalysisTool(
			name,
			description,
			schema,
			async (args, context, signal) =>
				withSourceErrors(async () => {
					beforeQuery?.(name, context);
					const { service, principal } = authorized(options, context);
					const result = await service.readPath(args.filePath, principal, signal);
					// The tool schemas accept only LAS options; this check binds that to the verified bytes.
					// A non-LAS source gets an explicit refusal, never a best-effort parse.
					if (result.artifact.format !== "las")
						throw new OtherToolError("This source is readable, but it is not a LAS log. Use review_dataset for it.");
					const analyzed = (file: string) =>
						withSource(result.artifact, () => analyze({ ...args, filePath: file }, context, signal));
					return service.parse(result, principal, analyzed, signal);
				}),
			toolOptions,
		);
}
