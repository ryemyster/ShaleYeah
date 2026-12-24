import { type CredentialResolver, credentialResolverFromConfig, modelCredentialResolver } from "./credentials.js";
import type { MCPExecutionContext } from "./mcp-http-access.js";
import {
	createFileModelCredentialResolver,
	createModelRuntime,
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
