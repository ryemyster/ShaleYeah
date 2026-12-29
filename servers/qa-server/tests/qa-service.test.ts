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
	const outcome = await f.service.run(ref, who);
	assert.deepEqual(
		outcome.results.map(({ status }) => status),
		["PASS", "FAIL", "PASS"],
	);
	assert.deepEqual([outcome.summary.status, outcome.summary.counts.failed], ["FAIL", 1]);
	assert.equal(outcome.work.status, "blocked");
	validateContract(outcome.work);
	assert.deepEqual(outcome.work.findings[0].basis, "measured");
	assert.equal(outcome.dataIsRight, "unknown", "a result is no proof that the data is right");
	const { sourceArtifacts, ...report } = await f.service.report(ref, outcome.resultRef, who);
	assert.deepEqual({ sourceArtifacts, ...report }, outcome);
	assert.deepEqual((await f.service.report(ref, undefined, who)).resultRef, outcome.resultRef, "the newest one");
	assert.ok(!Object.hasOwn(report, "confidence"));
});

test("without a result there is nothing to report, and nothing is made up", async (t) => {
	const f = open(t);
	await assert.rejects(f.service.report(ref, undefined, who), { code: "no_result" });
	await assert.rejects(f.service.compose(ref, written(f.proposal), "r1", who), { code: "no_result" });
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
	assert.ok(changed.work.findings.every(({ basis, value }) => basis === "unknown" && value === null));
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
	await assert.rejects(service.report(ref, undefined, who), { code: "no_result" });
});

test("two tables are compared well by well, and an agency's record is a question and no verdict", async (t) => {
	const f = open(t);
	f.profile.rules = [depthRule];
	f.addTable(WELLS);
	f.addTable(PUBLISHED);
	const { results, summary } = await f.service.run(ref, who);
	assert.equal(summary.status, "FAIL");
	assert.deepEqual(results[0].defects, [
		{ location: "/records/1/TD_FT", reason: "reference_value_mismatch", observed: 24010, expected: 24100 },
		{ location: "/records/2", reason: "comparison_observation_missing" },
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
