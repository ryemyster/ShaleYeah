import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { ModelProviderError, type ModelRuntime } from "../src/model-provider.js";
import {
	loadHostModels,
	NOTE_LIMIT_MS,
	noNote,
	verifyModelOwner,
	writeReviewerNote,
} from "../src/synthesis-runtime.js";

const parity = JSON.parse(
	readFileSync(new URL("../../contracts/fixtures/model-profile-parity.json", import.meta.url), "utf8"),
);

function host(t: TestContext) {
	const root = realpathSync(mkdtempSync(path.join(tmpdir(), "employee-synthesis-")));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const write = (name: string, value: unknown, mode = 0o600) => {
		const file = path.join(root, name);
		writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value), { mode });
		return file;
	};
	const key = write("key", "synthesis-key-fixture");
	const profile = (purpose: string) => ({ ...parity.base, id: `x-${purpose}`, purpose, credentialRef: `file:${key}` });
	const models = {
		version: "0.2.0",
		agent: profile("agent"),
		synthesis: profile("synthesis"),
		judge: null,
		qualificationFile: null,
		endpointPolicy: { allowedEndpoints: [parity.base.endpoint], allowedResidency: [parity.base.residency] },
	};
	return { root, write, models };
}

test("a server has a model only if the host configures one", async (t) => {
	const { write, models } = host(t);
	assert.deepEqual(await loadHostModels("FIXTURE", {}), { credentials: undefined, modelRuntime: undefined });
	const { modelRuntime } = await loadHostModels("FIXTURE", { FIXTURE_MODEL_CONFIG_FILE: write("models.json", models) });
	const shown = JSON.stringify(modelRuntime?.publicProfile());
	assert.match(shown, /openai-compatible/);
	const { owner } = parity.base;
	const as = (employeeId: string) => ({ principal: { ...owner, employeeId, subjectId: "caller", scopes: [] } });
	assert.doesNotThrow(() => verifyModelOwner(modelRuntime, as(owner.employeeId) as never));
	assert.throws(() => verifyModelOwner(modelRuntime, as("another") as never), { code: "owner" });
	assert.throws(() => verifyModelOwner(undefined), { code: "configuration" });
	assert.ok(!shown.includes("credentialRef") && !shown.includes("synthesis-key-fixture"));
});

test("the host's credential resolver serves the model, and an unsafe file stops the start", async (t) => {
	const { root, write, models } = host(t);
	const credentials = write("credentials.json", { version: "0.1.0", auditFile: path.join(root, "audit.jsonl") });
	const env = {
		FIXTURE_MODEL_CONFIG_FILE: write("models.json", models),
		FIXTURE_CREDENTIAL_CONFIG_FILE: credentials,
	};
	const loaded = await loadHostModels("FIXTURE", env);
	assert.ok(loaded.credentials && loaded.modelRuntime);
	await assert.rejects(loadHostModels("FIXTURE", { FIXTURE_MODEL_CONFIG_FILE: write("open.json", models, 0o644) }));
});

test("a slow note is left out, so that the calculation still arrives in time", async () => {
	// An employee waits 30 seconds for a tool. Without a limit of its own, a slow note cost the whole answer.
	assert.ok(NOTE_LIMIT_MS <= 20_000);
	const slow = {
		generate: ({ signal }: { signal?: AbortSignal }) =>
			new Promise((_resolve, reject) => {
				signal?.addEventListener("abort", () => reject(new ModelProviderError("cancelled")), { once: true });
			}),
	} as unknown as ModelRuntime;
	const request = { system: "Explain", prompt: "NPV 1" };
	assert.deepEqual(await writeReviewerNote(slow, request, 5), noNote("too_slow"));
	const caller = new AbortController();
	const cancelled = writeReviewerNote(slow, { ...request, signal: caller.signal }, 5_000);
	caller.abort();
	await assert.rejects(cancelled, { code: "cancelled" });
});
