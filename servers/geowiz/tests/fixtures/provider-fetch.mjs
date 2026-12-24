// Explicit offline preload for tests only. The actual local launcher and native SDK adapters still execute.
import fs from "node:fs/promises";
import { parseReferenceModelConfig } from "@shaleyeah/sdk";

const config = JSON.parse(await fs.readFile(process.env.GEOWIZ_HTTP_CONFIG_FILE, "utf8"));
const profile = parseReferenceModelConfig(JSON.parse(await fs.readFile(config.modelConfigFile, "utf8"))).synthesis;
const key = (await fs.readFile(profile.credentialRef.slice(5), "utf8")).trim();
const output = { note: "Controlled offline input coverage requires human geological review", evidenceIds: ["curve:RHOB"] };
const text = JSON.stringify(output);
const model = "fixture-native-001";

const gemini = {
	key: (headers) => headers.get("x-goog-api-key") ?? headers.get("authorization")?.slice(7),
	model: (url) => (url.pathname.includes(`/${profile.model}:`) ? profile.model : undefined),
	reply: { candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }], modelVersion: model },
};
const families = {
	gemini,
	"vertex-gemini": gemini,
	anthropic: {
		key: (headers) => headers.get("authorization")?.slice(7),
		model: (_url, body) => body.model,
		reply: { id: "fixture", type: "message", role: "assistant", model, content: [{ type: "tool_use", id: "fixture-call", name: "submit_result", input: output }], stop_reason: "tool_use", usage: { input_tokens: 12, output_tokens: 16 } },
	},
	"openai-compatible": {
		key: (headers) => headers.get("authorization")?.slice(7),
		model: (_url, body) => body.model,
		reply: { model, choices: [{ message: { role: "assistant", content: text } }] },
	},
};

globalThis.fetch = async (resource, init) => {
	const family = families[profile.provider];
	const url = new URL(resource instanceof Request ? resource.url : String(resource));
	if (!url.href.startsWith(`${profile.endpoint}/`) || init?.redirect !== "error") throw new Error("Fixture vendor boundary failed");
	if (family.key(new Headers(init.headers)) !== key) throw new Error("Fixture credential boundary failed");
	const body = JSON.parse(String(init.body));
	// Current Claude models answer a forced tool with an error.
	if (["any", "tool"].includes(body.tool_choice?.type)) throw new Error("Fixture forced tool refused");
	if (family.model(url, body) !== profile.model) throw new Error("Fixture model boundary failed");
	await fs.appendFile(process.env.GEOWIZ_PROVIDER_FIXTURE_RECEIPT_FILE, `${JSON.stringify({ provider: profile.provider, model: profile.model, revision: profile.revision, requestObserved: true })}\n`, { mode: 0o600 });
	return new Response(JSON.stringify(family.reply), { headers: { "content-type": "application/json" } });
};
