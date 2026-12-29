import assert from "node:assert/strict";
import { test } from "node:test";
import { DevelopmentPacketService } from "../src/development-service.js";
import { dateOfDay } from "../src/schedule-dates.js";
import { developmentFixture, now, ref, who, written } from "./fixtures/development.js";

test("protected inventory, original evidence and byte citations retain project/revision identity", async () => {
	const f = developmentFixture();
	const inputs = await f.service.inspect(ref, who);
	assert.deepEqual(inputs.plan.projectRef, f.plan.projectRef);
	assert.equal(inputs.evidence.length, 6);
	assert.ok(inputs.evidence.every((d) => d.sections.every((s) => !Object.hasOwn(s, "text"))));
	const selected = { evidenceRef: f.corpus.documents[0].evidenceRef, sectionId: "basis" };
	const page = await f.service.readEvidence(ref, selected, who, 0, 40);
	assert.equal(page.text, Array.from(f.corpus.documents[0].sections[0].text).slice(0, 40).join(""));
	assert.equal(page.offsetUnit, "unicode-code-points");
	const result = await f.service.cite(ref, { ...selected, quote: "Préparation" }, who);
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

test("planning, timeline and monitoring views preserve scenarios and unreported status without inventing authority", async () => {
	const f = developmentFixture();
	for (const view of ["plans", "timeline", "progress"] as const) {
		const result = await f.service.calculate(ref, view, who);
		assert.equal(result.view, view);
		assert.equal(result.development.operationalApproval, false);
		assert.equal(result.development.capitalApproval, false);
		assert.equal(result.sourceArtifacts.length, 3);
		if ("scenarios" in result.development && result.development.scenarios)
			assert.equal(result.development.scenarios[0].finishDayExact, "7");
		if ("progress" in result.development && result.development.progress)
			assert.equal(result.development.progress.completeActualCostExact, null);
	}
	const draft = await f.service.draft(ref, f.proposal, "r1", who);
	assert.equal(draft.work.status, "ready_for_review");
	assert.ok(draft.work.findings.some((v) => v.value === "1570/1" && v.unit === "USD"));
	assert.ok(draft.work.findings.some((v) => v.value === "7/1" && v.unit === "elapsed-day"));
	assert.equal(draft.development.adoptedPlan, false);
	f.corpus.constraints.pop();
	f.texts.set("corpus", JSON.stringify(f.corpus));
	f.bind();
	const missing = await f.service.draft(ref, f.proposal, "r2", who);
	assert.equal(missing.work.status, "blocked");
	assert.ok(missing.development.exceptions.some((e) => e.code === "missing_constraint"));
	await assert.rejects(f.service.calculate(ref, "invented", who));
});

test("option membership order is distinct from scheduling priority and reported comparison order", async () => {
	const f = developmentFixture();
	f.plan.options[0].activityIds = ["D", "C", "B", "A"];
	f.texts.set("plan", JSON.stringify(f.plan));
	f.bind();
	const draft = await f.service.draft(ref, f.proposal, "r1", who);
	assert.equal(draft.work.status, "ready_for_review");
	assert.deepEqual(
		draft.development.scenarios[0].activities.map((a) => a.activityId),
		["D", "C", "B", "A"],
	);
	assert.deepEqual(
		draft.development.scenarios[0].activities.map((a) => a.startDayExact),
		["6/1", "2/1", "2/1", "0/1"],
	);
	assert.equal(draft.development.scenarios[0].finishDayExact, "7/1");
	assert.deepEqual(
		draft.development.progress.scenarioComparisons[0].activities.map((a) => a.activityId),
		["A", "B", "C", "D"],
	);
});

test("foreign actors, tampered bytes, denied export and unsafe content cannot obtain useful work", async () => {
	const f = developmentFixture();
	for (const actor of [
		{ ...who, customerId: "foreign" },
		{ ...who, employeeId: "foreign" },
		{ ...who, scopes: [] },
	])
		await assert.rejects(f.service.inspect(ref, actor), /access_denied/);
	const changed = new DevelopmentPacketService({
		...f.options,
		fetchSource: async (r, p, o) => {
			const result = await f.fetchSource(r, p, o);
			result.bytes[0] ^= 1;
			return result;
		},
	});
	await assert.rejects(changed.inspect(ref, who), /source_binding_mismatch/);
	f.setOperations(["read"]);
	assert.equal((await f.service.inspect(ref, who)).plan.asOfDate, "2026-11-24");
	await assert.rejects(f.service.draft(ref, f.proposal, "r1", who), /source_use_denied/);
	f.setGuard(async () => false);
	await assert.rejects(f.service.inspect(ref, who), /unsafe_content/);
});

test("rights, bytes, task revision and freshness are checked after asynchronous output scanning", async () => {
	for (const mutate of [
		(f: ReturnType<typeof developmentFixture>) => f.revoke(),
		(f: ReturnType<typeof developmentFixture>) => {
			f.current.task.revision = "changed";
		},
		(f: ReturnType<typeof developmentFixture>) => {
			f.texts.set("corpus", `${f.texts.get("corpus")} `);
		},
		(f: ReturnType<typeof developmentFixture>) => f.setClock(() => new Date(now.getTime() + 86401 * 1000)),
	]) {
		const f = developmentFixture();
		f.setGuard(async (text) => {
			if (text.includes('"kind":"work-product"')) mutate(f);
			return true;
		});
		await assert.rejects(f.service.draft(ref, f.proposal, "r1", who));
	}
});

test("invalid pagination, missing evidence and cancellation fail before protected reads", async () => {
	const f = developmentFixture();
	let calls = 0;
	const service = new DevelopmentPacketService({
		...f.options,
		fetchSource: async (r, p, o) => {
			calls++;
			return f.fetchSource(r, p, o);
		},
	});
	await assert.rejects(service.readSource(f.current.corpusSourceRef, who, -1, 20), /invalid_pagination/);
	await assert.rejects(
		service.readEvidence(ref, { evidenceRef: f.corpus.documents[0].evidenceRef, sectionId: "basis" }, who, 0, 32001),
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
	assert.throws(() => new DevelopmentPacketService({ ...f.options, maxSourceAgeSeconds: 0 }), /configuration/);
	f.current.task.inputs.pop();
	await assert.rejects(service.inspect(ref, who), /source_binding_mismatch/);
});

test("a public record is shown to the employee, and never becomes a duration, a date or a constraint", async () => {
	const f = developmentFixture();
	const before = await f.service.draft(ref, f.proposal, "r1", who);
	assert.deepEqual((await f.service.inspect(ref, who)).publicRecords, []);
	f.addPublicRecord();
	const { publicRecords } = await f.service.inspect(ref, who);
	const [record] = publicRecords;
	assert.deepEqual([record.sourceRef.id, record.rowCount, record.complete], ["evidence.plan-approvals", 2, true]);
	assert.deepEqual(record.units, []);
	assert.equal(record.rows[0].PLAN_CTRL_NUM, "99901");
	assert.match((await f.service.readSource(record.sourceRef, who)).text, /99902/);
	for (const view of ["plans", "timeline", "progress"]) {
		const result = await f.service.calculate(ref, view, who);
		assert.deepEqual(result.development.publicRecordRefs, [record.sourceRef]);
	}
	const after = await f.service.draft(ref, f.proposal, "r1", who);
	assert.deepEqual(after.development, before.development);
	assert.deepEqual(after.work.findings, before.work.findings);
	assert.equal(after.work.evidence.length, 4);
	f.addPublicRecord('{"rows": []}');
	await assert.rejects(f.service.inspect(ref, who), { code: "source_binding_mismatch" });
});

test("a section names only the source that it came from, and the document's own identity", async () => {
	const f = developmentFixture();
	const [document] = f.corpus.documents;
	const { evidenceRef, sections, ...identity } = document;
	const page = await f.service.readEvidence(ref, { evidenceRef, sectionId: sections[0].sectionId }, who);
	assert.equal(page.sourceArtifact.evidence.id, "evidence.corpus");
	assert.ok(!("sourceArtifacts" in page) && !("sections" in page));
	assert.partialDeepStrictEqual(page, identity);
});

test("an option never stands alone: the result says that the best plan and the cost of the project are not known", async () => {
	const f = developmentFixture();
	const { development } = await f.service.calculate(ref, "plans", who);
	assert.ok("bestPlan" in development);
	assert.deepEqual([development.bestPlan, development.projectCost], ["unknown", "unknown"]);
	assert.match(development.bestPlanMeaning, /order of priority/);
});

test("a start and a finish carry their date, so that nobody has to work it out from a number of days", async () => {
	const f = developmentFixture();
	for (const view of ["plans", "timeline"]) {
		const { development } = await f.service.calculate(ref, view, who);
		assert.ok("scenarios" in development && development.scenarios && "dateMeaning" in development);
		const option = development.scenarios.find((row) => row.optionRef.id === "option.two")!;
		assert.deepEqual([option.finishDayExact, option.finishDate], ["7", "2026-11-29"]);
		const [first] = option.activities;
		assert.deepEqual([first.startDayExact, first.startDate], ["0", "2026-11-22"]);
		assert.deepEqual([first.finishDayExact, first.finishDate], ["2", "2026-11-24"]);
		assert.equal(option.milestones[0].finishDate, "2026-11-29");
		assert.match(development.dateMeaning, /start of the anchor date/);
	}
});

test("a date is the day in which a moment falls, and is unknown where the day is", () => {
	const calendar = { anchorDate: "2024-02-28", unit: "elapsed-day" };
	const at = (day: string | null, given = calendar) => dateOfDay(day, given);
	assert.deepEqual(
		["0/1", "1/1", "3/2", "2/1", "35/2"].map((day) => at(day)),
		["2024-02-28", "2024-02-29", "2024-02-29", "2024-03-01", "2024-03-16"],
	);
	assert.equal(at(null), null);
	assert.equal(at("1/1", { ...calendar, unit: "working-day" }), null, "working days are no calendar days");
	assert.equal(at("999999999999/1"), null, "no date is better than a wrong one");
});

test("a section that does not exist is refused with the ones that do, so that nobody calls the document missing", async () => {
	const f = developmentFixture();
	const [document] = f.corpus.documents;
	const { evidenceRef } = document;
	const names = new RegExp(`${evidenceRef.id} ${evidenceRef.revision}: ${document.sections[0].sectionId}`);
	const wrong = { evidenceRef: { id: "evidence.other", revision: "r1" }, sectionId: "basis" };
	await assert.rejects(f.service.readEvidence(ref, wrong, who), names);
	await assert.rejects(f.service.cite(ref, { ...wrong, quote: "Supplied" }, who), names);
});

test("an answer to a question that nobody asked is refused with the questions of the task", async () => {
	const f = developmentFixture();
	const draft = written(f.proposal);
	draft.observations[0].questionId = "q1";
	const names = new RegExp(`observation 1, the questions are ${f.plan.questions.map(({ id }) => id).join(", ")}`);
	await assert.rejects(f.service.compose(ref, draft, "r1", who), names);
});

test("the employee reads days and amounts as decimals, and the packet for the reviewer keeps the exact fractions", async () => {
	const { service, proposal } = developmentFixture();
	const { development: read } = await service.calculate(ref, "plans", who);
	const { development: kept } = await service.draft(ref, proposal, "r1", who);
	const [shown] = Reflect.get(read, "scenarios");
	const [stored] = kept.scenarios;
	assert.match(stored.finishDayExact ?? "", /^\d+\/1$/);
	assert.equal(`${shown.finishDayExact}/1`, stored.finishDayExact);
	assert.equal(`${shown.costs.totalExact}/1`, stored.costs.totalExact);
});
