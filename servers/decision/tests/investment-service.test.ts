import assert from "node:assert/strict";
import { test } from "node:test";
import { InvestmentPacketService } from "../src/investment-service.js";
import { investmentFixture, now, ref, who, written } from "./fixtures/investment.js";

test("protected project inputs, original evidence and byte citations retain project/revision identity", async () => {
	const f = investmentFixture();
	const inputs = await f.service.inspect(ref, who);
	assert.deepEqual(inputs.plan.projectRef, f.plan.projectRef);
	assert.equal(inputs.evidence.length, 4);
	assert.ok(inputs.evidence.every((d) => d.sections.every((s) => !Object.hasOwn(s, "text"))));
	const selected = { evidenceRef: f.corpus.documents[0].evidenceRef, sectionId: "case" };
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

test("the three advisory views preserve supplied constraints and exact unreviewed work", async () => {
	const f = investmentFixture();
	for (const view of ["decision", "bid", "portfolio"] as const) {
		const result = await f.service.calculate(ref, view, who);
		assert.equal(result.view, view);
		assert.equal(result.investment.capitalApproval, false);
		assert.equal(result.investment.bindingBid, false);
		assert.equal(result.sourceArtifacts.length, 3);
	}
	const draft = await f.service.draft(ref, f.proposal, "r1", who);
	assert.equal(draft.work.status, "ready_for_review");
	assert.ok(draft.work.findings.some((v) => v.value === "3/7" && v.unit === "declared-exposure-fraction"));
	assert.ok(draft.work.findings.some((v) => v.value === "10500000.00" && v.unit === "USD"));
	assert.equal(draft.investment.transactionApproval, false);
	f.corpus.specialists.pop();
	f.texts.set("corpus", JSON.stringify(f.corpus));
	f.bind();
	const missing = await f.service.draft(ref, f.proposal, "r2", who);
	assert.equal(missing.work.status, "blocked");
	assert.ok(missing.investment.exceptions.some((e) => e.code === "missing_specialist"));
	await assert.rejects(f.service.calculate(ref, "invented", who));
});

test("citation creation preserves valid Unicode and rejects malformed source or quote text", async () => {
	const f = investmentFixture();
	const selected = { evidenceRef: f.corpus.documents[0].evidenceRef, sectionId: "case" };
	f.corpus.documents[0].sections[0].text = String.fromCharCode(0xfffd);
	f.texts.set("corpus", JSON.stringify(f.corpus));
	f.bind();
	const quote = String.fromCharCode(0xfffd);
	assert.equal((await f.service.cite(ref, { ...selected, quote }, who)).citation.quote, quote);
	await assert.rejects(f.service.cite(ref, { ...selected, quote: String.fromCharCode(0xd800) }, who), /invalid_quote/);
	f.corpus.documents[0].sections[0].text = String.fromCharCode(0xd800);
	f.texts.set("corpus", JSON.stringify(f.corpus));
	f.bind();
	await assert.rejects(f.service.cite(ref, { ...selected, quote }, who), /invalid_source_text/);
});

test("foreign actors, tampered bytes, denied export and unsafe content cannot obtain useful work", async () => {
	const f = investmentFixture();
	for (const actor of [
		{ ...who, customerId: "foreign" },
		{ ...who, employeeId: "foreign" },
		{ ...who, scopes: [] },
	])
		await assert.rejects(f.service.inspect(ref, actor), /access_denied/);
	const changed = new InvestmentPacketService({
		...f.options,
		fetchSource: async (r, p, o) => {
			const result = await f.fetchSource(r, p, o);
			result.bytes[0] ^= 1;
			return result;
		},
	});
	await assert.rejects(changed.inspect(ref, who), /source_binding_mismatch/);
	f.setOperations(["read"]);
	assert.equal((await f.service.inspect(ref, who)).plan.asOfDate, "2026-12-02");
	await assert.rejects(f.service.draft(ref, f.proposal, "r1", who), /source_use_denied/);
	f.setGuard(async () => false);
	await assert.rejects(f.service.inspect(ref, who), /unsafe_content/);
});

test("rights, bytes, task revision and freshness are checked after asynchronous output scanning", async () => {
	for (const mutate of [
		(f: ReturnType<typeof investmentFixture>) => f.revoke(),
		(f: ReturnType<typeof investmentFixture>) => {
			f.current.task.revision = "changed";
		},
		(f: ReturnType<typeof investmentFixture>) => {
			f.texts.set("corpus", `${f.texts.get("corpus")} `);
		},
		(f: ReturnType<typeof investmentFixture>) => f.setClock(() => new Date(now.getTime() + 86401 * 1000)),
	]) {
		const f = investmentFixture();
		f.setGuard(async (text) => {
			if (text.includes('"kind":"work-product"')) mutate(f);
			return true;
		});
		await assert.rejects(f.service.draft(ref, f.proposal, "r1", who));
	}
});

test("invalid pagination, missing evidence and cancellation fail before protected reads", async () => {
	const f = investmentFixture();
	let calls = 0;
	const service = new InvestmentPacketService({
		...f.options,
		fetchSource: async (r, p, o) => {
			calls++;
			return f.fetchSource(r, p, o);
		},
	});
	await assert.rejects(service.readSource(f.current.corpusSourceRef, who, -1, 20), /invalid_pagination/);
	await assert.rejects(
		service.readEvidence(ref, { evidenceRef: f.corpus.documents[0].evidenceRef, sectionId: "case" }, who, 0, 32001),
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
	assert.throws(() => new InvestmentPacketService({ ...f.options, maxSourceAgeSeconds: 0 }), /configuration/);
	f.current.task.inputs.pop();
	await assert.rejects(service.inspect(ref, who), /source_binding_mismatch/);
});

test("a public record is shown to the employee, and never becomes a value, a bid or a comparable", async () => {
	const f = investmentFixture();
	const before = await f.service.draft(ref, f.proposal, "r1", who);
	assert.deepEqual((await f.service.inspect(ref, who)).publicRecords, []);
	f.addPublicRecord();
	const { publicRecords } = await f.service.inspect(ref, who);
	const [record] = publicRecords;
	assert.deepEqual([record.sourceRef.id, record.rowCount, record.complete], ["evidence.lease-bids", 2, true]);
	assert.deepEqual(record.units, [
		{ field: "INITIAL_AREA", unit: "acre" },
		{ field: "BID_AMOUNT", unit: "USD" },
	]);
	assert.equal(record.rows[0].LEASE_NUMBER, "G99901");
	assert.match((await f.service.readSource(record.sourceRef, who)).text, /602500/);
	for (const view of ["decision", "bid", "portfolio"]) {
		const result = await f.service.calculate(ref, view, who);
		assert.deepEqual(result.investment.publicRecordRefs, [record.sourceRef]);
	}
	const after = await f.service.draft(ref, f.proposal, "r1", who);
	assert.deepEqual(after.investment, before.investment);
	assert.deepEqual(after.work.findings, before.work.findings);
	assert.equal(after.work.evidence.length, 4);
	f.addPublicRecord('{"rows": []}');
	await assert.rejects(f.service.inspect(ref, who), { code: "source_binding_mismatch" });
});

test("the inputs say that a public lease is no comparable that a specialist has judged", async () => {
	const f = investmentFixture();
	const { publicRecordsMeaning } = await f.service.inspect(ref, who);
	assert.match(publicRecordsMeaning, /no comparable that a specialist has judged/);
});

test("a section names only the source that it came from, and the document's own identity", async () => {
	const f = investmentFixture();
	const [document] = f.corpus.documents;
	const { evidenceRef, sections, ...identity } = document;
	const page = await f.service.readEvidence(ref, { evidenceRef, sectionId: sections[0].sectionId }, who);
	assert.equal(page.sourceArtifact.evidence.id, "evidence.corpus");
	assert.ok(!("sourceArtifacts" in page) && !("sections" in page));
	assert.partialDeepStrictEqual(page, identity);
});

test("each view says what its values do not show", async () => {
	const f = investmentFixture();
	for (const [view, name] of [
		["decision", "investmentApproved"],
		["bid", "marketValue"],
	]) {
		const { investment } = await f.service.calculate(ref, view, who);
		assert.equal(Reflect.get(investment, name), "unknown", `${view}: ${name}`);
	}
});

test("a specialist's work about another asset is refused before anything is compared", async () => {
	const f = investmentFixture();
	f.plan.requiredSpecialists[0].scope.assetId = "asset.elsewhere";
	f.texts.set("plan", JSON.stringify(f.plan));
	f.bind();
	for (const read of [f.service.inspect(ref, who), f.service.draft(ref, f.proposal, "r1", who)])
		await assert.rejects(read, { code: "upstream_scope_mismatch" });
});

test("a section that does not exist is refused with the ones that do, so that nobody calls the document missing", async () => {
	const f = investmentFixture();
	const [document] = f.corpus.documents;
	const { evidenceRef } = document;
	const names = new RegExp(`${evidenceRef.id} ${evidenceRef.revision}: ${document.sections[0].sectionId}`);
	const wrong = { evidenceRef: { id: "evidence.other", revision: "r1" }, sectionId: "case" };
	await assert.rejects(f.service.readEvidence(ref, wrong, who), names);
	await assert.rejects(f.service.cite(ref, { ...wrong, quote: "Supplied" }, who), names);
});

test("an answer to a question that nobody asked is refused with the questions of the task", async () => {
	const f = investmentFixture();
	const draft = written(f.proposal);
	draft.observations[0].questionId = "q1";
	const names = new RegExp(`observation 1, the questions are ${f.plan.questions.map(({ id }) => id).join(", ")}`);
	await assert.rejects(f.service.compose(ref, draft, "r1", who), names);
});
