import assert from "node:assert/strict";
import { test } from "node:test";
import { InfrastructurePacketService } from "../src/infrastructure-service.js";
import { infrastructureFixture, now, ref, who } from "./fixtures/infrastructure.js";

test("protected project inputs, original evidence and byte citations retain project/revision identity", async () => {
	const f = infrastructureFixture();
	const inputs = await f.service.inspect(ref, who);
	assert.deepEqual(inputs.plan.projectRef, f.plan.projectRef);
	assert.equal(inputs.evidence.length, 5);
	assert.ok(inputs.evidence.every((d) => d.sections.every((s) => !Object.hasOwn(s, "text"))));
	const selected = { evidenceRef: f.corpus.documents[0].evidenceRef, sectionId: "project" };
	const page = await f.service.readEvidence(ref, selected, who, 0, 40);
	assert.equal(page.text, Array.from(f.corpus.documents[0].sections[0].text).slice(0, 40).join(""));
	assert.equal(page.offsetUnit, "unicode-code-points");
	const result = await f.service.cite(ref, { ...selected, quote: "Préface" }, who);
	assert.ok(result.citation.endByte - result.citation.startByte > result.citation.quote.length);
	await assert.rejects(f.service.cite(ref, { ...selected, quote: "Capital authorized" }, who), /quote_unavailable/);
	f.corpus.documents[0].sections[0].text = "Repeated 🛢. Repeated 🛢.";
	f.texts.set("corpus", JSON.stringify(f.corpus));
	f.bind();
	await assert.rejects(f.service.cite(ref, { ...selected, quote: "Repeated 🛢." }, who), /ambiguous_quote/);
	assert.equal(
		(await f.service.cite(ref, { ...selected, quote: "Repeated 🛢.", occurrence: 1 }, who)).citation.startByte,
		15,
	);
	await assert.rejects(
		f.service.cite(ref, { ...selected, quote: "Repeated 🛢.", occurrence: 2 }, who),
		/quote_unavailable/,
	);
});

test("the four views preserve supplied constraints and exact unreviewed work", async () => {
	const f = infrastructureFixture();
	for (const view of ["pipeline", "facilities", "costs", "compliance"] as const) {
		const result = await f.service.calculate(ref, view, who);
		assert.equal(result.view, view);
		assert.equal(result.infrastructure.operationalApproval, false);
		assert.equal(result.infrastructure.capitalApproval, false);
		assert.equal(result.sourceArtifacts.length, 3);
	}
	const draft = await f.service.draft(ref, f.proposal, "r1", who);
	assert.equal(draft.work.status, "ready_for_review");
	assert.ok(draft.work.findings.some((v) => v.value === "1500/1" && v.unit === "bbl/d"));
	assert.ok(draft.work.findings.some((v) => v.value === "2050000.00" && v.unit === "USD"));
	assert.equal(draft.infrastructure.routeApproval, false);
	f.corpus.layers.shift();
	f.texts.set("corpus", JSON.stringify(f.corpus));
	f.bind();
	const missing = await f.service.draft(ref, f.proposal, "r2", who);
	assert.equal(missing.work.status, "blocked");
	assert.ok(missing.infrastructure.exceptions.some((e) => e.code === "missing_layer"));
	await assert.rejects(f.service.calculate(ref, "invented", who));
});

test("foreign actors, tampered bytes, denied export and unsafe content cannot obtain useful work", async () => {
	const f = infrastructureFixture();
	for (const actor of [
		{ ...who, customerId: "foreign" },
		{ ...who, employeeId: "foreign" },
		{ ...who, scopes: [] },
	])
		await assert.rejects(f.service.inspect(ref, actor), /access_denied/);
	const changed = new InfrastructurePacketService({
		...f.options,
		fetchSource: async (r, p, o) => {
			const result = await f.fetchSource(r, p, o);
			result.bytes[0] ^= 1;
			return result;
		},
	});
	await assert.rejects(changed.inspect(ref, who), /source_binding_mismatch/);
	f.setOperations(["read"]);
	assert.equal((await f.service.inspect(ref, who)).plan.asOfDate, "2026-11-30");
	await assert.rejects(f.service.draft(ref, f.proposal, "r1", who), /source_use_denied/);
	f.setGuard(async () => false);
	await assert.rejects(f.service.inspect(ref, who), /unsafe_content/);
});

test("rights, bytes, task revision and freshness are checked after asynchronous output scanning", async () => {
	for (const mutate of [
		(f: ReturnType<typeof infrastructureFixture>) => f.revoke(),
		(f: ReturnType<typeof infrastructureFixture>) => {
			f.current.task.revision = "changed";
		},
		(f: ReturnType<typeof infrastructureFixture>) => {
			f.texts.set("corpus", `${f.texts.get("corpus")} `);
		},
		(f: ReturnType<typeof infrastructureFixture>) => f.setClock(() => new Date(now.getTime() + 86401 * 1000)),
	]) {
		const f = infrastructureFixture();
		f.setGuard(async (text) => {
			if (text.includes('"kind":"work-product"')) mutate(f);
			return true;
		});
		await assert.rejects(f.service.draft(ref, f.proposal, "r1", who));
	}
});

test("invalid pagination, missing evidence and cancellation fail before protected reads", async () => {
	const f = infrastructureFixture();
	let calls = 0;
	const service = new InfrastructurePacketService({
		...f.options,
		fetchSource: async (r, p, o) => {
			calls++;
			return f.fetchSource(r, p, o);
		},
	});
	await assert.rejects(service.readSource(f.current.corpusSourceRef, who, -1, 20), /invalid_pagination/);
	await assert.rejects(
		service.readEvidence(ref, { evidenceRef: f.corpus.documents[0].evidenceRef, sectionId: "project" }, who, 0, 32001),
		/invalid_pagination/,
	);
	const controller = new AbortController();
	controller.abort();
	await assert.rejects(service.inspect(ref, who, controller.signal), /cancelled/);
	assert.equal(calls, 0);
	await assert.rejects(
		service.readEvidence(ref, { evidenceRef: { id: "missing", revision: "r1" }, sectionId: "missing" }, who),
		/evidence_unavailable/,
	);
	assert.throws(() => new InfrastructurePacketService({ ...f.options, maxSourceAgeSeconds: 0 }), /configuration/);
	f.current.task.inputs.pop();
	await assert.rejects(service.inspect(ref, who), /source_binding_mismatch/);
});
