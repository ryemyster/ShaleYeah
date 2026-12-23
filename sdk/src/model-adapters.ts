/**
 * One small adapter per provider family for server-side structured synthesis (#816).
 *
 * Every adapter sends one schema-bound request to the endpoint in the trusted profile and
 * returns the parsed result. To add a provider, write an adapter and register it below.
 */
import { constants } from "node:fs";
import fs from "node:fs/promises";
import { request as httpsRequest } from "node:https";
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import { OAuth2Client } from "google-auth-library";
import { type ModelProfile, type ModelProfileV2, ModelProviderError, type ModelTrust } from "./model-profiles.js";
import type { ModelInput } from "./model-provider.js";

export interface AdapterResult {
	output: unknown;
	reportedModelRevision?: string;
}
type Fetch = typeof globalThis.fetch;
type Adapter = (
	profile: ModelProfile,
	key: string | null,
	input: ModelInput,
	signal: AbortSignal,
	transport: Fetch,
) => Promise<AdapterResult>;
interface Family {
	adapter: Adapter;
	revision: string;
}

const TRANSIENT = new Set([408, 409, 429, 500, 502, 503, 504, 529]);
const MAX_RESPONSE_BYTES = 8_388_608;

function ambientProxy(): boolean {
	return process.env.NODE_USE_ENV_PROXY === "1" || process.execArgv.includes("--use-env-proxy");
}

/** Pin every vendor SDK request to the profile's origin, without redirects. */
function pinned(profile: ModelProfile, signal: AbortSignal, transport: Fetch): Fetch {
	if (transport === globalThis.fetch && ambientProxy()) throw new ModelProviderError("configuration");
	return async (resource, init) => {
		const url = new URL(resource instanceof Request ? resource.url : String(resource));
		if (url.origin !== new URL(profile.endpoint).origin || url.username || url.password)
			throw new ModelProviderError("configuration");
		return transport(resource, { ...init, redirect: "error", signal });
	};
}

const gemini: Adapter = async (profile, key, input, signal, transport) => {
	const vertex = profile.version === "0.2.0" && profile.provider === "vertex-gemini" ? profile.deployment : undefined;
	const httpOptions = {
		baseUrl: profile.endpoint,
		apiVersion: vertex ? "v1" : "v1beta",
		timeout: profile.limits.timeoutMs,
		retryOptions: { attempts: profile.limits.maxAttempts },
		fetch: pinned(profile, signal, transport),
	};
	let client: GoogleGenAI;
	if (vertex) {
		const authClient = new OAuth2Client();
		authClient.setCredentials({ access_token: key });
		client = new GoogleGenAI({
			vertexai: true,
			enterprise: true,
			project: vertex.project as string,
			location: vertex.region as string,
			googleAuthOptions: { authClient },
			httpOptions,
		});
	} else client = new GoogleGenAI({ apiKey: key as string, vertexai: false, enterprise: false, httpOptions });
	const response = await client.models.generateContent({
		model: profile.model,
		contents: input.prompt,
		config: {
			systemInstruction: input.system,
			maxOutputTokens: profile.limits.maxOutputTokens,
			responseMimeType: "application/json",
			responseJsonSchema: input.schema,
			abortSignal: signal,
		},
	});
	return { output: JSON.parse(response.text ?? ""), reportedModelRevision: response.modelVersion };
};

/** Current Claude models refuse a request that forces a tool, so the instruction asks for it. */
const SUBMIT_RESULT = "Return your result by calling the submit_result tool exactly once. Do not answer in text.";

const anthropic: Adapter = async (profile, key, input, signal, transport) => {
	const client = new Anthropic({
		apiKey: key,
		baseURL: profile.endpoint,
		timeout: profile.limits.timeoutMs,
		maxRetries: profile.limits.maxAttempts - 1,
		fetch: pinned(profile, signal, transport),
		logLevel: "off",
	});
	const response = await client.messages.create(
		{
			model: profile.model,
			max_tokens: profile.limits.maxOutputTokens,
			system: [input.system, SUBMIT_RESULT].filter(Boolean).join("\n\n"),
			messages: [{ role: "user", content: input.prompt }],
			tools: [
				{
					name: "submit_result",
					description: "Return the requested structured analysis",
					input_schema: input.schema as Anthropic.Tool.InputSchema,
				},
			],
			tool_choice: { type: "auto", disable_parallel_tool_use: true },
		},
		{ signal },
	);
	const result = response.content.filter((item) => item.type === "tool_use" && item.name === "submit_result");
	// After any other stop reason, a call can be cut off and still fit the schema.
	if (response.stop_reason !== "tool_use" || result.length !== 1 || result[0].type !== "tool_use")
		throw new ModelProviderError("output");
	return { output: result[0].input, reportedModelRevision: response.model };
};

async function readTrustFile(file: string, secret: boolean): Promise<Buffer> {
	const handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	try {
		const info = await handle.stat();
		const exposed = (info.mode & 0o077) !== 0 || (process.getuid && info.uid !== process.getuid());
		if (!info.isFile() || info.size > 1_048_576 || (secret && exposed)) throw new ModelProviderError("configuration");
		return await handle.readFile();
	} finally {
		await handle.close();
	}
}

/** Fetch with the operator's private CA and client certificate, which global fetch cannot take. */
async function privateTransport(trust: ModelTrust): Promise<Fetch> {
	const read = (file: string | null, secret = false) => (file ? readTrustFile(file, secret) : undefined);
	const tls = {
		ca: await read(trust.caFile),
		cert: await read(trust.clientCertificateFile),
		key: await read(trust.clientKeyFile, true),
	};
	return (resource, init) =>
		new Promise((resolve, reject) => {
			const outgoing = httpsRequest(
				String(resource),
				{
					...tls,
					method: init?.method,
					headers: init?.headers as Record<string, string>,
					signal: init?.signal ?? undefined,
				},
				(incoming) => {
					const chunks: Buffer[] = [];
					let size = 0;
					incoming.on("data", (chunk: Buffer) => {
						size += chunk.length;
						if (size > MAX_RESPONSE_BYTES) incoming.destroy(new Error("response limit"));
						else chunks.push(chunk);
					});
					incoming.on("error", reject);
					incoming.on("end", () => resolve(new Response(Buffer.concat(chunks), { status: incoming.statusCode })));
				},
			);
			outgoing.on("error", reject);
			outgoing.end(init?.body as string);
		});
}

const pause = (attempt: number) => new Promise((resolve) => setTimeout(resolve, Math.min(250 * 2 ** attempt, 1000)));

/** Retry only failures that are safe and likely to clear, within the attempt limit. */
async function postJson(send: Fetch, url: string, init: RequestInit, attempts: number): Promise<unknown> {
	// Every request here asks for JSON-schema output. These answers mean that the server does not
	// offer it, which an operator must not mistake for an outage.
	const refused = new Set([400, 404, 422, 501]);
	for (let attempt = 1; ; attempt++) {
		const response = await send(url, init).catch(() => undefined);
		if (response?.status === 200) {
			const text = await response.text();
			if (text.length > MAX_RESPONSE_BYTES) throw new ModelProviderError("output");
			return JSON.parse(text);
		}
		if (response && refused.has(response.status)) throw new ModelProviderError("capability");
		const transient = !response || TRANSIENT.has(response.status);
		if (!transient || attempt >= attempts || init.signal?.aborted) throw new ModelProviderError("provider");
		await pause(attempt - 1);
	}
}

const openAICompatible: Adapter = async (profile, key, input, signal, transport) => {
	const { deployment, trust, limits, endpoint, model } = profile as ModelProfileV2;
	const send = trust.caFile || trust.clientKeyFile ? await privateTransport(trust) : transport;
	const url = new URL(`${endpoint}/chat/completions`);
	if (deployment.apiVersion) url.searchParams.set("api-version", deployment.apiVersion);
	const system = input.system ? [{ role: "system", content: input.system }] : [];
	const reply = (await postJson(
		pinned(profile, signal, send),
		url.href,
		{
			method: "POST",
			headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
			body: JSON.stringify({
				model,
				[deployment.maxTokensField]: limits.maxOutputTokens,
				messages: [...system, { role: "user", content: input.prompt }],
				response_format: { type: "json_schema", json_schema: { name: "result", schema: input.schema } },
			}),
			signal,
		},
		limits.maxAttempts,
	)) as { model?: string; choices?: { message?: { content?: string | null; refusal?: string | null } }[] };
	const message = reply.choices?.[0]?.message;
	if (!message?.content || message.refusal) throw new ModelProviderError("output");
	try {
		return { output: JSON.parse(message.content), reportedModelRevision: reply.model };
	} catch {
		throw new ModelProviderError("output");
	}
};

const GOOGLE = "@google/genai@3.12.0";
// Claude on Vertex AI, Bedrock and Azure needs vendor packages that require a newer major
// version of the Anthropic SDK, so no server adapter is installed for those providers yet.
const FAMILIES: Partial<Record<ModelProfile["provider"], Family>> = {
	gemini: { adapter: gemini, revision: GOOGLE },
	"vertex-gemini": { adapter: gemini, revision: GOOGLE },
	anthropic: { adapter: anthropic, revision: "@anthropic-ai/sdk@1.23.0" },
	"openai-compatible": { adapter: openAICompatible, revision: "shaleyeah-openai-compatible@1" },
};

export function modelFamily(profile: ModelProfile): Family {
	const family = FAMILIES[profile.provider];
	if (!family) throw new ModelProviderError("capability");
	return family;
}
