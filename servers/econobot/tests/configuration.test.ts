import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { loadEconomicBinding } from "../src/configuration.js";
import { localBindingFixture } from "./fixtures/local-binding.js";
import { ref } from "./fixtures/scenario.js";

type Fixture = Awaited<ReturnType<typeof localBindingFixture>>;
type Binding = Awaited<ReturnType<typeof loadEconomicBinding>>;
/** Run against a binding, and always clean up. `prepare` changes the private configuration first. */
async function withBinding(
	prepare: (f: Fixture) => Promise<void> | void,
	run: (binding: Binding, f: Fixture) => Promise<void>,
) {
	const f = await localBindingFixture();
	let binding: Binding | undefined;
	try {
		await prepare(f);
		await f.write();
		binding = await loadEconomicBinding(f.file, { clock: f.clock });
		await run(binding, f);
	} finally {
		binding?.close();
		await f.close();
	}
}

test("independent private binding reads actual operator exports and enforces current read/export rights", async () => {
	const f = await localBindingFixture();
	let binding: Awaited<ReturnType<typeof loadEconomicBinding>> | undefined;
	try {
		binding = await loadEconomicBinding(f.file, { clock: f.clock });
		const result = await binding.service.inspect(ref, binding.localPrincipal);
		assert.equal(result.sourceArtifacts.length, 7);
		assert.ok((await fs.readFile(f.config.auditFile, "utf8")).includes('"eventType":"source"'));
		const source = await binding.service.readSource(f.basis.priceDeckRef, binding.localPrincipal);
		assert.match(source.text, /50,USD,bbl/);
		assert.equal((await binding.reviewer!()).subjectId, "human-owner");
		f.config.sourceOperations = ["read"];
		await f.write();
		await binding.service.inspect(ref, binding.localPrincipal);
		await assert.rejects(
			binding.service.sourceMetadata(f.basis.forecastRef, "export", binding.localPrincipal),
			/source_use_denied/,
		);
		await assert.rejects(binding.service.draft(ref, ["base"], "r1", binding.localPrincipal), /source_use_denied/);
		f.config.connectorConfiguration.grant.revoked = true;
		await f.write();
		await assert.rejects(binding.service.inspect(ref, binding.localPrincipal), /authority_denied|access_denied/);
	} finally {
		binding?.close();
		await f.close();
	}
});

test("tampered operator file and changed task/source bindings cannot keep an earlier source identity", async () => {
	const f = await localBindingFixture();
	let binding: Awaited<ReturnType<typeof loadEconomicBinding>> | undefined;
	try {
		binding = await loadEconomicBinding(f.file, { clock: f.clock });
		await fs.appendFile(path.join(f.inputs, "prices.csv"), "base,2,99999,USD,bbl\n");
		await assert.rejects(binding.service.inspect(ref, binding.localPrincipal), { code: "revision_mismatch" });
		f.config.task.revision = "r2";
		await f.write();
		await assert.rejects(binding.service.inspect(ref, binding.localPrincipal), /configuration_changed/);
	} finally {
		binding?.close();
		await f.close();
	}
});

test("private binding rejects public config permissions and changed byte identities", async () => {
	const f = await localBindingFixture();
	try {
		await fs.chmod(f.file, 0o644);
		await assert.rejects(loadEconomicBinding(f.file, { clock: f.clock }));
		await fs.chmod(f.file, 0o600);
		const binding = await loadEconomicBinding(f.file, { clock: f.clock });
		try {
			const text = await fs.readFile(path.join(f.inputs, "assumptions.csv"), "utf8");
			await fs.writeFile(path.join(f.inputs, "assumptions.csv"), `${text}private,${f.secret}\n`);
			// A changed byte identity is rejected even before the content scanner.
			await assert.rejects(
				binding.service.inspect(ref, binding.localPrincipal),
				(error: unknown) => error instanceof Error && !error.message.includes(f.secret),
			);
		} finally {
			binding.close();
		}
	} finally {
		await f.close();
	}
});

test("the content scanner blocks a correctly hashed source containing a configured credential", async () => {
	const f = await localBindingFixture({ unsafeSource: true });
	let binding: Awaited<ReturnType<typeof loadEconomicBinding>> | undefined;
	try {
		binding = await loadEconomicBinding(f.file, { clock: f.clock });
		await assert.rejects(
			binding.service.inspect(ref, binding.localPrincipal),
			(error: unknown) =>
				error instanceof Error && /unsafe_content/.test(error.message) && !error.message.includes(f.secret),
		);
		assert.ok(!(await fs.readFile(f.config.auditFile, "utf8")).includes(f.secret));
	} finally {
		binding?.close();
		await f.close();
	}
});

test("the shared connector runtime publishes each source, with the identity that the operator declared", async () => {
	await withBinding(
		() => {},
		async (binding, f) => {
			const { sourceArtifacts } = await binding.service.inspect(ref, binding.localPrincipal);
			for (const artifact of sourceArtifacts) {
				const expected = f.fetched(artifact.evidence.id).artifact;
				// The runtime names the parser that really checked the file.
				const comparable = { parserRef: null, licenseNotes: null };
				assert.deepEqual({ ...artifact, ...comparable }, { ...expected, ...comparable });
			}
		},
	);
});

test("the audit names each source that was requested, read or refused", async () => {
	await withBinding(
		() => {},
		async (binding, f) => {
			await binding.service.readSource(f.basis.costRef, binding.localPrincipal);
			await fs.appendFile(path.join(f.inputs, "costs.csv"), "\n");
			await assert.rejects(binding.service.readSource(f.basis.costRef, binding.localPrincipal), {
				code: "revision_mismatch",
			});
			const events = (await fs.readFile(f.config.auditFile, "utf8"))
				.trim()
				.split("\n")
				.map((line) => JSON.parse(line))
				.filter((event) => event.eventType === "source");
			assert.deepEqual([...new Set(events.map((event) => event.status))], ["started", "succeeded", "blocked"]);
			const reference = { ...f.basis.costRef, kind: "source", sha256: f.basis.costRef.revision };
			for (const event of events) assert.deepEqual(event.refs, [reference]);
		},
	);
});

for (const [name, change, code] of [
	[
		"a source outside the grant",
		(f: Fixture) => f.config.connectorConfiguration.grant.sourceIds.splice(0, 1),
		"access_denied",
	],
	[
		"a file outside the operator's folder",
		(f: Fixture) => {
			f.config.connectorConfiguration.sources[0].locator = "../access-key";
		},
		/^(access_denied|source_unavailable|invalid_contract)$/,
	],
	[
		"a source older than the limit",
		(f: Fixture) => {
			for (const source of f.config.connectorConfiguration.sources) source.evidence.asOf = "2025-12-01T00:00:00Z";
		},
		"stale_evidence",
	],
	[
		"bytes that do not match the declared hash",
		(f: Fixture) => {
			f.config.connectorConfiguration.sources[0].evidence.hash.value = "0".repeat(64);
		},
		"revision_mismatch",
	],
] as const)
	test(`${name} is refused, and nothing replaces it`, async () => {
		await assert.rejects(
			withBinding(
				(f) => void change(f),
				async (binding) => void (await binding.service.inspect(ref, binding.localPrincipal)),
			),
			{ code },
		);
	});

test("a read by someone else, or without the role's scope, is refused before the file is opened", async () => {
	await withBinding(
		() => {},
		async (binding, f) => {
			await fs.rm(f.inputs, { recursive: true });
			const who = binding.localPrincipal;
			for (const [caller, code] of [
				[{ ...who, subjectId: "someone-else" }, "source_use_denied"],
				[{ ...who, scopes: ["economics:read"] }, "access_denied"],
			] as const)
				await assert.rejects(binding.service.inspect(ref, caller), { code });
			// Only now is the file looked for, and it is gone.
			await assert.rejects(binding.service.inspect(ref, who), { code: "source_unavailable" });
		},
	);
});
