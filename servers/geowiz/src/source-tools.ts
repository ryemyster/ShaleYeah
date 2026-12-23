import { type ConnectorRuntime, SourceAccessError, type SourcePrincipal } from "@shaleyeah/connectors";
import { type MCPExecutionContext, ModelProviderError, ServerFactory } from "@shaleyeah/sdk";
import { LASInputError } from "./tools/las-parse.js";

export interface SourceBinding {
	sourceRuntime?: ConnectorRuntime;
	localSourcePrincipal?: SourcePrincipal;
}

export async function withSourceErrors<T>(run: () => Promise<T>) {
	try {
		return await run();
	} catch (error) {
		if (error instanceof LASInputError)
			return {
				success: false,
				error: error.message,
				inputError: { code: error.code, ...(error.line === undefined ? {} : { line: error.line }) },
				error_type: "permanent",
			};
		if (!(error instanceof SourceAccessError)) throw error;
		return {
			success: false,
			error: error.message,
			sourceError: { code: error.code },
			error_type:
				error.code === "access_denied" || error.code === "authority_denied" || error.code === "scope_mismatch"
					? "auth_required"
					: error.code === "source_unavailable"
						? "retryable"
						: "permanent",
		};
	}
}

/** Read one configured source as the authenticated caller. A path argument can name nothing else. */
export async function fetchApproved(
	options: SourceBinding,
	filePath: string,
	context?: MCPExecutionContext,
	signal?: AbortSignal,
) {
	const sources = options.sourceRuntime;
	const principal = context?.principal ?? options.localSourcePrincipal;
	if (!sources || !principal) throw new SourceAccessError("access_denied");
	return { sources, principal, result: await sources.fetch(sources.requestForPath(filePath), principal, signal) };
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
					if (args.outputPath !== undefined) throw new SourceAccessError("unsupported_capability");
					const { sources, principal, result } = await fetchApproved(options, args.filePath, context, signal);
					// The tool schemas accept only LAS options; this check binds that to the verified bytes.
					// A non-LAS source gets an explicit refusal, never a best-effort parse.
					if (result.artifact.format !== "las") throw new SourceAccessError("unsupported_capability");
					return sources.withSnapshot(
						result,
						principal,
						async (filePath) => {
							try {
								const {
									fileInfo: _fileInfo,
									fileMetadata: _fileMetadata,
									...analysis
								} = await analyze({ ...args, filePath }, context, signal);
								return { ...analysis, sourceArtifact: result.artifact };
							} catch (error) {
								if (error instanceof LASInputError)
									return {
										success: false,
										error: error.message,
										inputError: { code: error.code, ...(error.line === undefined ? {} : { line: error.line }) },
										error_type: "permanent",
										sourceArtifact: result.artifact,
									};
								if (error instanceof ModelProviderError) throw error;
								throw new SourceAccessError("source_unavailable");
							}
						},
						signal,
					);
				}),
			toolOptions,
		);
}
