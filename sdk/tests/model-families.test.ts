/**
 * Server synthesis on operator-chosen endpoints (#816). Profile rules are shared with the
 * Python employee runtime through contracts/fixtures/model-profile-parity.json.
 */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createServer } from "node:https";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createModelRuntime, parseModelProfile, parseReferenceModelConfig } from "../src/model-provider.js";
import { issueCertificates } from "./fixtures/certificates.js";

type Value = Record<string, unknown>;
interface Case {
	name: string;
	patch?: Value;
	remove?: string[];
}
const parity = JSON.parse(
	await fs.readFile(new URL("../../contracts/fixtures/model-profile-parity.json", import.meta.url), "utf8"),
) as { base: Value; accepted: Case[]; rejected: Case[] };

function profile(item: Case | undefined, changes: Value = {}): Value {
	const value: Value = { ...structuredClone(parity.base), ...structuredClone(item?.patch ?? {}), ...changes };
	for (const key of item?.remove ?? []) delete value[key];
	return value;
}
const named = (name: string, changes: Value = {}) =>
	profile(
		parity.accepted.find((item) => item.name === name),
		{ purpose: "synthesis", ...changes },
	);

for (const item of parity.accepted)
	test(`accepted: ${item.name}`, () => assert.deepEqual(parseModelProfile(profile(item)), profile(item)));
for (const item of parity.rejected)
	test(`rejected: ${item.name}`, () =>
		assert.throws(() => parseModelProfile(profile(item)), { message: "Invalid model provider configuration" }));

const schema = {
	type: "object",
	properties: { note: { type: "string", minLength: 1 } },
	required: ["note"],
	additionalProperties: false,
};
const key = "fixture-credential-value";
const chatReply = (content: string | null, extra: Value = {}) => ({
	model: "served-001",
	choices: [{ message: { role: "assistant", content, ...extra } }],
});

function runtime(settings: Value, respond: (url: string, init: RequestInit) => Response) {
	return createModelRuntime(parseModelProfile(settings), {
		resolveCredential: async () => key,
		fetch: async (resource, init) =>
			respond(resource instanceof Request ? resource.url : String(resource), init as RequestInit),
	});
}

test("an OpenAI-compatible endpoint receives the schema, key and pinned model, and nothing else is called", async () => {
	const calls: { url: string; init: RequestInit; body: Value }[] = [];
	const model = runtime(named("dated API version"), (url, init) => {
		calls.push({ url, init, body: JSON.parse(String(init.body)) as Value });
		return Response.json(chatReply('{"note":"Reviewed coverage"}'));
	});
	const result = await model.generate({ prompt: "Facts", system: "Rules", schema });
	assert.deepEqual(result.output, { note: "Reviewed coverage" });
	assert.equal(calls.length, 1);
	assert.equal(calls[0].url, "https://models.internal.example/v1/chat/completions?api-version=2025-04-01-preview");
	assert.equal(new Headers(calls[0].init.headers).get("authorization"), `Bearer ${key}`);
	assert.equal(calls[0].init.redirect, "error");
	assert.deepEqual(calls[0].body, {
		model: "fixture-model-001",
		max_tokens: 512,
		messages: [
			{ role: "system", content: "Rules" },
			{ role: "user", content: "Facts" },
		],
		response_format: { type: "json_schema", json_schema: { name: "result", schema } },
	});
	assert.equal(result.metadata.reportedModelRevision, "served-001");
	assert.equal(result.metadata.residency, "on-premises");
	const shown = JSON.stringify(model.publicProfile());
	assert.ok(!shown.includes("credentialRef") && !shown.includes("trust"));
});

test("Gemini on Vertex AI uses the short-lived token at the configured project and region", async () => {
	const calls: { url: string; headers: Headers }[] = [];
	const model = runtime(named("Gemini on Vertex AI"), (url, init) => {
		calls.push({ url, headers: new Headers(init.headers) });
		return Response.json({
			candidates: [{ content: { role: "model", parts: [{ text: '{"note":"Cloud"}' }] }, finishReason: "STOP" }],
			modelVersion: "served-001",
		});
	});
	assert.deepEqual((await model.generate({ prompt: "Facts", schema })).output, { note: "Cloud" });
	assert.equal(
		calls[0].url,
		"https://us-central1-aiplatform.googleapis.com/v1/projects/operator-project/locations/us-central1/publishers/google/models/fixture-model-001:generateContent",
	);
	assert.equal(calls[0].headers.get("authorization"), `Bearer ${key}`);
	assert.equal(calls[0].headers.get("x-goog-api-key"), null);
});

test("Claude cloud providers are refused at startup because no server adapter is installed", () => {
	for (const name of ["Claude on Vertex AI, global", "Claude on Bedrock", "Claude on Azure"])
		assert.throws(() => runtime(named(name), () => Response.json({})), { code: "capability" });
});

test("a local server needs no credential; retries stay bounded; bad replies are errors", async () => {
	const local = createModelRuntime(parseModelProfile(named("local server without a key")), {
		resolveCredential: async () => assert.fail("a profile without a credential must not resolve one"),
		fetch: async (_resource, init) => {
			assert.equal(new Headers(init?.headers).get("authorization"), null);
			return Response.json(chatReply('{"note":"Local"}'));
		},
	});
	assert.deepEqual((await local.generate({ prompt: "Facts", schema })).output, { note: "Local" });
	for (const [statuses, calls, code] of [
		[[503, 200], 2, null],
		[[429, 429], 2, "provider"],
		[[401], 1, "provider"],
		[[400], 1, "capability"],
		[[422], 1, "capability"],
	] as const) {
		let seen = 0;
		const model = runtime(named("internal gateway"), () => {
			const status = statuses[seen++];
			return status === 200
				? Response.json(chatReply('{"note":"Recovered"}'))
				: Response.json({ error: { message: `private detail ${key}` } }, { status });
		});
		if (code) await assert.rejects(model.generate({ prompt: "Facts", schema }), { code });
		else assert.deepEqual((await model.generate({ prompt: "Facts", schema })).output, { note: "Recovered" });
		assert.equal(seen, calls);
	}
	for (const reply of [chatReply("not json"), chatReply(null, { refusal: "No" }), { choices: [] }])
		await assert.rejects(
			runtime(named("internal gateway"), () => Response.json(reply)).generate({ prompt: "F", schema }),
		);
});

test("an internal gateway needs the configured private CA and client certificate", async (t) => {
	const directory = await fs.mkdtemp(path.join(os.tmpdir(), "model-tls-"));
	t.after(() => fs.rm(directory, { recursive: true, force: true }));
	const files = await issueCertificates(directory);
	if (!files) return t.skip("the openssl command is not installed");
	let served = 0;
	const server = createServer(
		{
			ca: await fs.readFile(files.ca),
			cert: await fs.readFile(files.server),
			key: await fs.readFile(files.serverKey),
			requestCert: true,
			rejectUnauthorized: true,
		},
		(request, response) => {
			request.resume().on("end", () => {
				served++;
				response.setHeader("content-type", "application/json");
				response.end(JSON.stringify(chatReply('{"note":"Internal"}')));
			});
		},
	);
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	t.after(() => server.close());
	const { port } = server.address() as { port: number };
	const attempt = (trust: Value) => {
		const settings = named("internal gateway", {
			endpoint: `https://127.0.0.1:${port}/v1`,
			trust: { network: "loopback", caFile: null, clientCertificateFile: null, clientKeyFile: null, ...trust },
			limits: { ...(parity.base.limits as Value), maxAttempts: 1 },
		});
		return createModelRuntime(parseModelProfile(settings), { resolveCredential: async () => key }).generate({
			prompt: "Facts",
			schema,
		});
	};
	const trusted = { caFile: files.ca, clientCertificateFile: files.client, clientKeyFile: files.clientKey };
	assert.deepEqual((await attempt(trusted)).output, { note: "Internal" });
	await assert.rejects(attempt({}), { code: "provider" });
	await assert.rejects(attempt({ caFile: files.ca }), { code: "provider" });
	await fs.chmod(files.clientKey, 0o644);
	await assert.rejects(attempt(trusted));
	assert.equal(served, 1, "no request is sent before trust is established");
});

test("the operator's endpoint and residency policy applies to every profile", () => {
	const agent = named("internal gateway", { purpose: "agent" });
	const synthesis = named("internal gateway", { credentialRef: "secret:vault/operator-demo/geologist/synthesis" });
	const policy = { allowedEndpoints: [agent.endpoint], allowedResidency: ["on-premises"] };
	const value = { version: "0.2.0", agent, synthesis, judge: null, endpointPolicy: policy, qualificationFile: null };
	assert.equal(parseReferenceModelConfig(value).synthesis.provider, "openai-compatible");
	const judge = named("internal gateway", {
		purpose: "judge",
		credentialRef: "secret:vault/operator-demo/geologist/judge",
	});
	for (const changes of [
		{ endpointPolicy: { ...policy, allowedEndpoints: ["https://other.example/v1"] } },
		{ endpointPolicy: { ...policy, allowedResidency: ["vendor-hosted"] } },
		{ endpointPolicy: undefined },
		{ judge },
		{ version: "0.1.0" },
	])
		assert.throws(() => parseReferenceModelConfig({ ...value, ...changes }), /configuration/);
	assert.ok(parseReferenceModelConfig({ ...value, judge: { ...judge, model: "independent-judge-001" } }).judge);
});
