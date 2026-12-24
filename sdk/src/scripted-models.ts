/** Models with a made-up answer, for a server's own tests. The runtime with its limits and output check is
 * the real one. This shows that the connection works, not that a real model is good at the work. */
import {
	createModelRuntime,
	type ModelInput,
	type ModelProfile,
	ModelProviderError,
	type ModelRuntime,
} from "./model-provider.js";

type Owner = ModelProfile["owner"];
const network = { caFile: null, clientCertificateFile: null, clientKeyFile: null };
const cloud = { residency: "vendor-hosted", trust: { ...network, network: "public" } };
const VENDORS = {
	gemini: { ...cloud, endpoint: "https://generativelanguage.googleapis.com" },
	anthropic: { ...cloud, endpoint: "https://api.anthropic.com" },
	"openai-compatible": {
		endpoint: "https://models.internal.example/v1",
		residency: "on-premises",
		trust: { ...network, network: "private" },
	},
};
export type ScriptedVendor = keyof typeof VENDORS;
const profile = (provider: ScriptedVendor, owner: Owner) =>
	({
		version: "0.2.0",
		id: "scripted-synthesis",
		revision: "r1",
		purpose: "synthesis",
		owner,
		provider,
		model: "scripted-model-001",
		modelRevision: "scripted-001",
		credentialRef: "secret:synthesis",
		deployment: { project: null, region: null, apiVersion: null, maxTokensField: "max_tokens" },
		capabilities: { toolUse: true, structuredOutput: true },
		limits: { timeoutMs: 5000, maxAttempts: 1, maxOutputTokens: 512, maxRequests: 1, maxInputChars: 65536 },
		...VENDORS[provider],
	}) as ModelProfile;
const resolveCredential = async () => "synthesis-key-fixture";

/** Answers without any network format. */
export const scriptedModel = (owner: Owner, answer: (input: ModelInput) => Record<string, unknown>): ModelRuntime =>
	createModelRuntime(profile("openai-compatible", owner), {
		resolveCredential,
		adapter: async (_profile, _key, input) => ({ output: answer(input) }),
	});
export const failingModel = (owner: Owner): ModelRuntime =>
	scriptedModel(owner, () => {
		throw new ModelProviderError("provider");
	});

function vendorReply(provider: ScriptedVendor, output: Record<string, unknown>) {
	const text = JSON.stringify(output);
	if (provider === "gemini")
		return { candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }] };
	if (provider === "openai-compatible")
		return { model: "scripted-model-001", choices: [{ message: { role: "assistant", content: text } }] };
	const call = { type: "tool_use", id: "call-1", name: "submit_result", input: output };
	const usage = { input_tokens: 12, output_tokens: 16 };
	const message = { id: "msg-1", type: "message", role: "assistant", model: "scripted-model-001" };
	return { ...message, content: [call], stop_reason: "tool_use", usage };
}
/** The provider's own adapter, answered on its own network format. */
export const vendorModel = (provider: ScriptedVendor, owner: Owner, output: Record<string, unknown>): ModelRuntime =>
	createModelRuntime(profile(provider, owner), {
		resolveCredential,
		fetch: async () => Response.json(vendorReply(provider, output)),
	});
