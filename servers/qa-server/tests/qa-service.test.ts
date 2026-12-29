import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { validateContract } from "@shaleyeah/contracts";
import { QAService } from "../src/qa-service.js";
import { depthRule, PUBLISHED, qaFixture, ref, WELLS, who, written } from "./fixtures/qa.js";

function open(t: TestContext) {
	const f = qaFixture();
	t.after(f.close);
	return f;
}

test("the rules run on the permitted files, and the kept result is the same when it is read again", async (t) => {
	const f = open(t);
	const inputs = await f.service.inspect(ref, who);
	assert.deepEqual(
		inputs.data.map(({ sourceRef }) => sourceRef.id),
		["evidence.input", "evidence.reference"],
	);
	assert.deepEqual([inputs.profile.rules.length, inputs.unreadSources], [3, []]);
	assert.match(inputs.resultMeaning, /run_quality_tests/, "the list of files does not say whether they passed");
	assert.ok(!JSON.stringify(inputs).includes("unreviewed"), "it was read as: nobody checked the data");
	const outcome = await f.service.run(ref, who);
	assert.deepEqual(
		outcome.results.map(({ status }) => status),
		["PASS", "FAIL", "PASS"],
	);
	assert.deepEqual([outcome.summary.status, outcome.summary.counts.failed], ["FAIL", 1]);
	assert.deepEqual(outcome.results[0].evidenceIds, ["evidence.input"]);
	assert.equal(outcome.profile.id, "rules.normalized", "named once, and not with each rule");
	for (const word of ["blocked", "unreviewed"])
		assert.ok(!JSON.stringify(outcome).includes(word), "nothing in a result can be read as the state of a review");
	assert.equal(outcome.dataIsRight, "unknown", "a result is no proof that the data is right");
	const { sourceArtifacts, ...report } = await f.service.report(ref, outcome.resultRef, who);
	assert.deepEqual({ sourceArtifacts, ...report }, outcome);
	assert.deepEqual((await f.service.report(ref, undefined, who)).resultRef, outcome.resultRef, "the newest one");
	assert.ok(!Object.hasOwn(report, "confidence"));
});

test("whoever asks for the newest result gets one, also if nobody ran the rules yet", async (t) => {
	const f = open(t);
	await assert.rejects(f.service.report(ref, { id: "result.qa.1", revision: "r1" }, who), { code: "unknown_result" });
	const report = await f.service.report(ref, undefined, who);
	assert.equal(report.summary.status, "FAIL");
	assert.deepEqual(
		f.store.newest(f.current.task.scope),
		report.resultRef,
		"it is kept, so that a proposal can rest on it",
	);
	f.setOperations(["read"]);
	await assert.rejects(f.service.report(ref, undefined, who), { code: "source_use_denied" });
});

test("a number that no result has is named to the reviewer, whoever wrote it", async (t) => {
	const f = open(t);
	f.profile.rules = [depthRule];
	f.addTable(WELLS);
	f.addTable(PUBLISHED);
	f.settle();
	await f.service.run(ref, who);
	const propose = async (reason: string) =>
		(await f.service.compose(ref, { ...written(f.proposal), reason }, "r1", who)).disposition;
	assert.deepEqual((await propose("90 ft apart, 65 ft over the tolerance")).unsupportedNumbers, []);
	const wrong = await propose("Well 608111111111 differs by 90 ft, 36 ft over the tolerance of 25 ft");
	assert.deepEqual(wrong.unsupportedNumbers, ["36"]);
	const right = await propose("24,010 ft against 24,100 ft. 0% of the rules passed, and none in full");
	assert.deepEqual(right.unsupportedNumbers, []);
});

test("a proposal needs a result that somebody saw", async (t) => {
	const f = open(t);
	await assert.rejects(f.service.compose(ref, written(f.proposal), "r1", who), { code: "no_result" });
});

test("a result ID that nobody kept is no question of rights, and the refusal says what to do", async (t) => {
	const f = open(t);
	const { resultRef } = await f.service.run(ref, who);
	const mistyped = { ...resultRef, id: resultRef.id.slice(0, -1) };
	const refused = { code: "unknown_result", message: /without an ID it is the newest result/ };
	await assert.rejects(f.service.report(ref, mistyped, who), refused);
	await assert.rejects(f.service.compose(ref, { ...written(f.proposal), resultRef: mistyped }, "r1", who), refused);
});

for (const [name, change] of [
	["another rule", (f) => (f.profile.rules[0].field = "grossPay")],
	["other data", (f) => (f.data.rows[0].wellId = "wellbore.2")],
	["a file that is gone since", (f) => f.refuse("reference", "source_unavailable")],
] as [string, (f: ReturnType<typeof qaFixture>) => void][])
	test(`${name}: the kept result no longer counts`, async (t) => {
		const f = open(t);
		const { resultRef } = await f.service.run(ref, who);
		change(f);
		f.bind();
		await assert.rejects(f.service.report(ref, resultRef, who), { code: "revision_mismatch" });
	});

test("a file that cannot be read is named, its rules are not passed, and the others still run", async (t) => {
	const f = open(t);
	for (const [code, status, reason] of [
		["source_unavailable", "UNTESTED", "reference_unavailable"],
		["conflicting_evidence", "UNTESTED", "reference_unavailable"],
	] as const) {
		f.refuse("reference", code);
		const { results, unreadSources, summary } = await f.service.run(ref, who);
		assert.deepEqual([results[2].status, results[2].reason], [status, reason]);
		assert.deepEqual(
			unreadSources.map(({ ref: { id }, code }) => [id, code]),
			[["evidence.reference", code]],
		);
		assert.equal(summary.status, "FAIL", "the units are still wrong");
	}
	const { work } = await f.service.compose(ref, written(f.proposal), "r1", who).catch(() => ({ work: undefined }));
	assert.equal(work, undefined, "there is no exception while a rule is untested");
	f.settle();
	const blocked = (await f.service.compose(ref, written(f.proposal), "r1", who)).work;
	assert.deepEqual([blocked.status, blocked.blockers[0].references[0].id], ["blocked", "evidence.reference"]);
	f.refuse("input", "revision_mismatch");
	const changed = await f.service.run(ref, who);
	assert.equal(changed.summary.status, "ERROR");
	const { findings } = (await f.service.compose(ref, written(f.proposal), "r1", who)).work;
	assert.ok(findings.every(({ basis, value }) => basis === "unknown" && value === null));
});

test("a missing right, a missing rule file and a missing policy stop the work, and are no result", async (t) => {
	const f = open(t);
	f.refuse("input", "access_denied");
	await assert.rejects(f.service.run(ref, who), { code: "access_denied" });
	for (const name of ["rules", "policy"]) {
		f.restore();
		f.refuse(name, "source_unavailable");
		await assert.rejects(f.service.run(ref, who), { code: "source_unavailable" });
	}
	f.restore();
	assert.equal(f.store.newest(f.current.task.scope), undefined);
	f.setOperations(["read"]);
	const { resultRef } = await f.service.run(ref, who);
	await assert.rejects(f.service.report(ref, resultRef, who), { code: "source_use_denied" });
	await assert.rejects(f.service.run(ref, { ...who, scopes: ["source:read"] }), { code: "access_denied" });
});

test("rules or a policy that are written wrong name the file, and nothing runs", async (t) => {
	const f = open(t);
	Object.assign(f.profile, { script: "approve()" });
	f.bind();
	await assert.rejects(f.service.inspect(ref, who), /invalid_inputs \(rules\)/);
	Reflect.deleteProperty(f.profile, "script");
	f.dispositionPolicy.maxTtlSeconds = 0;
	f.bind();
	await assert.rejects(f.service.inspect(ref, who), /invalid_inputs \(policy\)/);
});

test("a result that may not be given out is not kept either", async (t) => {
	const f = open(t);
	f.setGuard(async (text) => !text.includes("unit_mismatch"));
	await assert.rejects(f.service.run(ref, who), { code: "unsafe_content" });
	assert.equal(f.store.newest(f.current.task.scope), undefined);
});

test("a result ends when the operator said so", async (t) => {
	const f = open(t);
	const service = new QAService({ ...f.options, retentionSeconds: 60 });
	const { resultRef } = await service.run(ref, who);
	f.setClock(() => new Date("2026-12-28T12:01:01.000Z"));
	await assert.rejects(service.report(ref, resultRef, who), { code: "expired" });
	assert.notDeepEqual((await service.report(ref, undefined, who)).resultRef, resultRef, "the rules run again");
});

test("two tables are compared well by well, and an agency's record is a question and no verdict", async (t) => {
	const f = open(t);
	f.profile.rules = [depthRule];
	f.addTable(WELLS);
	f.addTable(PUBLISHED);
	const { results, summary } = await f.service.run(ref, who);
	assert.equal(summary.status, "FAIL");
	assert.deepEqual(results[0].defects, [
		{
			location: "/records/1/TD_FT",
			wellId: "608111111111",
			reason: "reference_value_mismatch",
			observed: 24010,
			reference: 24100,
			unit: "ft",
			difference: 90,
			tolerance: 25,
			overTolerance: 65,
		},
	]);
	assert.deepEqual(results[0].untestedRows, [
		{
			location: "/records/2/TD_FT",
			wellId: "608122222222",
			reason: "comparison_observation_missing",
			observed: null,
			reference: 18500,
			unit: "ft",
			noValueIn: ["evidence.wells"],
		},
	]);
	assert.deepEqual(results[0].rowCounts, { total: 2, evaluated: 1, passed: 0, failed: 1, untested: 1 });
	const { data } = await f.service.inspect(ref, who);
	assert.deepEqual(data.at(-1)?.units, PUBLISHED.units);
});

test("a disposition is a proposal beside the result, which stays what it was", async (t) => {
	const f = open(t);
	const { resultRef } = await f.service.run(ref, who);
	const { work, disposition } = await f.service.compose(ref, written(f.proposal), "r1", who);
	validateContract(work);
	assert.equal(work.findings[0].basis, "measured");
	assert.deepEqual([work.status, work.blockers, work.review.status], ["ready_for_review", [], "unreviewed"]);
	assert.deepEqual(disposition.observedReport.resultRef, resultRef);
	assert.equal(disposition.observedReport.summary.status, "FAIL");
	assert.equal(disposition.proposal.expiresAt, "2026-12-28T12:30:00.000Z", "as long as the owner allows");
	const { approvalAllowed, professionalCertification, sourceCorrection } = disposition;
	assert.deepEqual([approvalAllowed, professionalCertification, sourceCorrection], [false, false, false]);
	assert.deepEqual((await f.service.draft(ref, f.proposal, "r1", who)).disposition, disposition);
	assert.equal((await f.service.report(ref, resultRef, who)).summary.status, "FAIL");
});

for (const [name, change, says] of [
	["an action that the owner does not allow", (f) => (f.dispositionPolicy.allowedActions = ["defer"]), /allows defer/],
	["a stranger as the repair owner", (f) => (f.dispositionPolicy.repairOwners = ["someone"]), /one of someone/],
	["a longer time than allowed", (f) => (f.dispositionPolicy.maxTtlSeconds = 60), /60 seconds at most/],
	["a time that is over", (f) => (f.proposal.proposal.expiresAt = "2026-12-28T11:00:00.000Z"), /expired/],
	["an exception for a critical defect", (f) => (f.profile.rules[1].severity = "critical"), /not for rule[.]units/],
	[
		"an exception for a rule that did not run",
		(f) => (f.profile.rules[2].referenceSourceId = "evidence.absent"),
		/not for rule[.]reference/,
	],
	["an exception without a defect", (f) => (f.profile.rules[1].expectedUnit = "ft"), /no rule failed/],
] as [string, (f: ReturnType<typeof qaFixture>) => void, RegExp][])
	test(`${name} is refused, and the refusal says why`, async (t) => {
		const f = open(t);
		change(f);
		f.bind();
		await f.service.run(ref, who);
		await assert.rejects(f.service.draft(ref, f.proposal, "r1", who), says);
	});

test("an owner may allow exceptions for critical defects, and a repair can always be asked for", async (t) => {
	const f = open(t);
	f.profile.rules[1].severity = "critical";
	f.dispositionPolicy.allowCriticalExceptions = true;
	f.bind();
	await f.service.run(ref, who);
	assert.equal((await f.service.draft(ref, f.proposal, "r1", who)).disposition.proposal.action, "accept_exception");
	f.dispositionPolicy.allowCriticalExceptions = false;
	f.settle();
	f.bind();
	assert.equal((await f.service.draft(ref, f.proposal, "r1", who)).disposition.proposal.action, "request_repair");
});

test("a proposal cannot carry an approval, a repair or an empty reason", async (t) => {
	const f = open(t);
	await f.service.run(ref, who);
	for (const patch of [{ action: "repair_source" }, { approved: true }, { reason: " " }, { expiresAt: "soon" }]) {
		const { proposal } = f.proposal;
		await assert.rejects(f.service.draft(ref, { ...f.proposal, proposal: { ...proposal, ...patch } }, "r1", who));
		await assert.rejects(f.service.compose(ref, { ...written(f.proposal), ...patch }, "r1", who));
	}
});
