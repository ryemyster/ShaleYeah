/** The operator's private file: who may read what, and that every read leaves a record. */
import assert from "node:assert/strict";
import { chmodSync, readFileSync, statSync, symlinkSync } from "node:fs";
import { type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { AnyConnectorConfiguration } from "@shaleyeah/contracts";
import { credentialResolverFromConfig } from "@shaleyeah/sdk";
import { loadGeologyBinding } from "../src/configuration.js";
import { localBindingFixture } from "./fixtures/local-binding.js";
import { operatorFiles } from "./fixtures/operator-files.js";
import { reviewFixture } from "./fixtures/review-fixture.js";
import { sourceConfig } from "./fixtures/source-config.mjs";

const sample = fileURLToPath(new URL("sample-files/sample.las", import.meta.url));
const operator = { subjectId: "operator", customerId: "fixture", employeeId: "geologist" };

async function fixture(t: TestContext) {
	const connector: AnyConnectorConfiguration = await sourceConfig(sample, operator);
	const f = operatorFiles(connector);
	t.after(f.close);
	return { ...f, connector, id: connector.sources[0].evidence.id };
}
async function open(t: TestContext, file: string, options: Parameters<typeof loadGeologyBinding>[1] = {}) {
	const binding = await loadGeologyBinding(file, options);
	t.after(binding.close);
	return binding;
}

test("a shared, linked or malformed private file is refused", async (t) => {
	const f = await fixture(t);
	chmodSync(f.file, 0o644);
	await assert.rejects(loadGeologyBinding(f.file));
	chmodSync(f.file, 0o600);
	symlinkSync(f.file, f.inside("linked"));
	await assert.rejects(loadGeologyBinding(f.inside("linked")));
	f.privateFile("geology.json", "not json");
	await assert.rejects(loadGeologyBinding(f.file));
	// The three files of earlier versions are not read as this one.
	f.privateFile("geology.json", f.connector);
	await assert.rejects(loadGeologyBinding(f.file));
});

test("a setting without effect is refused: the connector states how old a source may be", async (t) => {
	const f = await fixture(t);
	Object.assign(f.value, { maxSourceAgeSeconds: 60 });
	f.write();
	await assert.rejects(loadGeologyBinding(f.file), /maxSourceAgeSeconds/);
});

test("every read is recorded in a private file, and a source that lost its rights is refused at once", async (t) => {
	const f = await fixture(t);
	const { service, localPrincipal, reviewWorkflow } = await open(t, f.file);
	assert.equal(reviewWorkflow, undefined);
	const { artifact } = await service.readById(f.id, localPrincipal);
	assert.equal(artifact.evidence.hash.value, f.connector.sources[0].evidence.hash.value);
	const retrieved = f.events().at(-1);
	assert.deepEqual([retrieved.eventType, retrieved.status], ["source", "succeeded"]);
	assert.equal(retrieved.refs[0].sha256, f.connector.sources[0].evidence.hash.value);
	assert.equal(statSync(f.value.auditFile).mode & 0o777, 0o600);

	const refused = async (code: RegExp) => assert.rejects(service.readById(f.id, localPrincipal), code);
	f.connector.grant.revoked = true;
	f.write();
	await refused(/authority_denied/);
	f.connector.grant.revoked = false;
	f.connector.manifest.revision = "r2";
	f.write();
	await refused(/configuration_changed/);
	f.connector.manifest.revision = "r1";
	f.value.sourceOperations = ["export"];
	f.write();
	await refused(/source_use_denied/);
	f.value.sourceOperations = ["read"];
	f.write();
	await service.readById(f.id, localPrincipal);
	const { id, revision } = f.value.task;
	const words = {
		findingType: "general",
		title: "A finding",
		summary: "Anything",
		confidence: 0,
		dataSource: f.id,
		assumptions: [],
		uncertainty: "All of it",
	};
	await assert.rejects(service.draft({ id, revision }, words, "r1", localPrincipal), /source_use_denied/);
	await assert.rejects(service.readById(f.id, { ...localPrincipal, subjectId: "somebody" }), /source_use_denied/);
	await assert.rejects(service.readById(f.id, { ...localPrincipal, scopes: [] }), /access_denied/);
	chmodSync(f.value.auditFile, 0o644);
	await refused(/source_unavailable|verification|access_denied/);
});

test("a source that the task does not name is not read", async (t) => {
	const f = await fixture(t);
	f.value.task.inputs = [];
	f.write();
	const { service, localPrincipal } = await open(t, f.file);
	const refused = { code: "unknown_source" };
	await assert.rejects(service.readById(f.id, localPrincipal), refused);
	await assert.rejects(service.readPath(sample, localPrincipal), refused);
	await assert.rejects(service.health(f.id, localPrincipal), refused);
	await assert.rejects(service.reviewSource(f.id, localPrincipal), refused);
});

test("a source answers to its ID, its address in the task and its path, and anything else is not in the task", async (t) => {
	const f = await fixture(t);
	const { service, localPrincipal } = await open(t, f.file);
	const [{ uri, revision }] = f.value.task.inputs;
	for (const name of [f.id, uri, sample]) {
		const { artifact } = await service.readPath(name, localPrincipal);
		assert.equal(artifact.artifact.revision, revision, name);
	}
	// "Access denied" sent a model in a rehearsal looking for a permission that was not missing. Later, "source not supplied"
	// for a mistyped address made it tell the person, in every further answer, that the data is missing.
	const there = `Geowiz knows no source of this task by that name. These are there and can be read, by their ID: ${f.id} (las).`;
	for (const name of [`urn:sha256:${"0".repeat(64)}`, `${sample}.other`, "../sample.las", f.value.task.id]) {
		await assert.rejects(service.readPath(name, localPrincipal), { code: "unknown_source", message: there });
		await assert.rejects(service.readById(name, localPrincipal), { code: "unknown_source", message: there });
	}
	// Somebody who may read nothing learns nothing.
	const stranger = { ...localPrincipal, subjectId: "somebody" };
	await assert.rejects(service.readPath("another.las", stranger), (error: Error) => {
		assert.ok(!error.message.includes(f.id));
		return error.message.includes("no source of this task by that name");
	});
});

test("a source credential resolves as the source's own employee and is audited without its value", async (t) => {
	const f = await fixture(t);
	f.privateFile("key", "source-key-fixture-value\n");
	const settings = f.privateFile("credentials.json", {
		version: "0.1.0",
		auditFile: f.inside("credential-audit.jsonl"),
	});
	const read = async (credentialRef: string) => {
		Object.assign(f.connector, { credentialRef });
		f.write();
		const credentials = await credentialResolverFromConfig(settings);
		const { service, localPrincipal } = await open(t, f.file, { credentials });
		return service.readById(f.id, localPrincipal);
	};
	await read(`file:${f.inside("key")}`);
	await assert.rejects(read("secret:vault/fixture/another-employee/source"), { code: "source_unavailable" });
	const audit = readFileSync(f.inside("credential-audit.jsonl"), "utf8");
	const events = audit
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line));
	assert.deepEqual(
		events.map((event) => [event.purpose, event.outcome]),
		[
			["source", "resolved"],
			["source", "denied"],
		],
	);
	assert.ok(!audit.includes("source-key-fixture-value"));
});

test("a 0.2.0 connector with the file transport gives the same evidence, and an unknown transport stops", async (t) => {
	const f = await fixture(t);
	const read = async (connector: object) => {
		Object.assign(f.value, { connectorConfiguration: connector });
		f.write();
		const { service, localPrincipal } = await open(t, f.file);
		return { ...(await service.readPath(sample, localPrincipal)).artifact, retrievedAt: null };
	};
	const old = await read(f.connector);
	const {
		adapterRef,
		workspaceRoot,
		credentialRef: _none,
		...shared
	} = f.connector as unknown as Record<string, object>;
	const selected = {
		...shared,
		contractVersion: "0.2.0",
		manifest: { ...shared.manifest, contractVersion: "0.2.0" },
		transport: { ref: adapterRef, settings: { workspaceRoot } },
		auth: null,
	};
	assert.deepEqual(await read(selected), old);
	const missing = { ...selected, transport: { ref: { id: "not-installed", version: "0.1.0" }, settings: {} } };
	await assert.rejects(read(missing), { code: "unsupported_capability" });
});

test("the reviewer is the enrolled user of this machine, and no secret passes the review", async (t) => {
	const r = await reviewFixture();
	t.after(async () => r.close());
	const review = {
		policy: r.policy,
		localReviewer: { uid: process.getuid?.() ?? 0, subjectId: r.reviewer.subjectId },
	};
	const f = operatorFiles(r.config, review);
	t.after(f.close);
	const { reviewWorkflow: workflow, reviewer } = await open(t, f.file);
	assert.ok(workflow && reviewer);
	const human = await reviewer();
	assert.deepEqual([human.subjectId, human.scopes], [r.reviewer.subjectId, ["geowiz:human-review"]]);
	const pending = await workflow.prepare(r.candidate, r.requester, null);
	assert.equal((await workflow.inspect(pending.reviewId, human)).packetDigest, pending.packetDigest);
	await assert.rejects(
		workflow.decide(pending.reviewId, pending.packetDigest, "approve", "fixture-secret-value", human),
		{ code: "unsafe_content" },
	);
	review.localReviewer.uid += 1;
	f.write();
	await assert.rejects(reviewer(), { code: "authority_denied" });
	review.localReviewer.uid -= 1;
	review.localReviewer.subjectId = r.requester.subjectId;
	f.write();
	await assert.rejects(reviewer());
});

test("the log and the map of a rehearsal can be read, and work for its reviewer can be written", async (t) => {
	const f = await localBindingFixture();
	t.after(f.close);
	const { service, reviewWorkflow, localPrincipal } = await open(t, f.file);
	assert.ok(reviewWorkflow);
	const [log, map] = f.current.task.inputs;
	assert.equal((await service.readById(log.id, localPrincipal)).artifact.format, "las");
	const { layers } = await service.describe(await service.readById(map.id, localPrincipal), localPrincipal);
	assert.equal(layers.length, 1);
	const words = {
		findingType: "quality-assessment",
		title: "The log has gaps in one curve",
		summary: "Four samples of NPHI are missing",
		confidence: 0.5,
		dataSource: log.id,
		assumptions: [],
		uncertainty: "Nobody measured the accuracy",
	};
	const { work } = await service.draft(f.current.task, words, "r1", localPrincipal);
	assert.deepEqual([work.blockers, work.review.status], [[], "unreviewed"]);
	assert.equal(await reviewWorkflow.findingCount(), 0);
});
