import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { validateContract } from "@shaleyeah/contracts";
import { workSha256 } from "@shaleyeah/sdk";
import {
	assumed,
	measured,
	type ReportFixture,
	ref,
	reportFixture,
	sharedForecast,
	sharedWork,
	unknown,
	who,
} from "./fixtures/report.js";

const drafted = (f: ReportFixture, change: object = {}) =>
	f.service.compose(ref, { ...f.proposal, ...change }, "r1", who);

test("the employee sees what the owner asks for and whose work there is, and each work as it was approved", async () => {
	const f = reportFixture();
	const inputs = await f.service.inspect(ref, who);
	assert.equal(inputs.requirements.audience, "Asset owner");
	assert.deepEqual(
		inputs.works.map(({ sourceId, employeeId, approvedBy, unknownFindings }) => [
			sourceId,
			employeeId,
			approvedBy,
			unknownFindings,
		]),
		[
			["evidence.geology", "geologist", "person", 0],
			["evidence.economics", "economist", "person", 0],
		],
	);
	assert.equal(inputs.sourcesAgree, "unknown");
	const geology = await f.service.readWork(ref, "evidence.geology", who);
	assert.deepEqual(geology.reviewed.findings, f.works.geology.work.findings);
	assert.equal(geology.reviewReason, "Checked against the source");
	await assert.rejects(f.service.readWork(ref, "evidence.other", who), /reviewed works are evidence.geology/);
});

test("a report holds every value of every source with its unit, basis and origin, and changes none", async () => {
	const f = reportFixture();
	const { work, publication } = await drafted(f);
	validateContract(work);
	assert.deepEqual([work.status, work.review.status, work.confidence], ["ready_for_review", "unreviewed", undefined]);
	const { markdown } = publication;
	for (const line of [
		"- finding.net-pay: 0 ft (measured)",
		"- finding.depth: 9850 ft (measured)",
		"- finding.irr: 12% (source: 0.12 fraction; assumed)",
		"- Assumption assumption.price: The price stays as it is",
		"Source confidence: 0 (fraction)",
		"Prepared by: geologist, task task.geologist",
		"Approved: 2026-12-19T12:00:00Z, by reviewer.economist",
		"- Synthetic data. No reserves are certified",
		"_Written by the Reporter and not verified. The values below count._",
	])
		assert.ok(markdown.includes(line), line);
	assert.match(markdown, /## Highlights\n- finding\.net-pay: 0 ft \(measured\)\. From geologist/);
	assert.deepEqual(
		work.findings.map(({ value, unit, basis }) => [value, unit, basis]),
		[
			[0, "ft", "measured"],
			[9850, "ft", "measured"],
			[0.12, "fraction", "assumed"],
		],
	);
	assert.deepEqual(work.findings[0].evidenceIds, ["evidence.geology"]);
	assert.equal(new Set(work.assumptions.map(({ id }) => id)).size, 2, "one ID in two sources stays two things");
	assert.equal(publication.publicationAllowed, false);
	assert.deepEqual(await drafted(f), await drafted(f), "the same words give the same report");
});

test("a value that is not highlighted is still in the report, and an unknown one stays unknown", async () => {
	const f = reportFixture();
	f.works.geology = sharedWork("geologist", [
		measured("finding.net-pay", 0, "ft"),
		unknown("finding.porosity", "The curve is absent"),
	]);
	f.bind();
	const { publication } = await drafted(f, { summary: "Porosity is not known." });
	assert.match(publication.markdown, /- finding\.porosity: unavailable \(The curve is absent\)/);
	assert.match(publication.markdown, /## Open points\n- Unknown: finding\.porosity \(evidence\.geology\)/);
	assert.deepEqual(publication.openPoints.unknown, [
		{ sourceId: "evidence.geology", findingId: "finding.porosity", reason: "The curve is absent" },
	]);
});

test("a return in percent is not multiplied again, and a missing confidence stays missing", async () => {
	const f = reportFixture();
	f.works.economics = sharedWork("economist", [assumed("finding.irr", 12, "%")]);
	delete f.works.economics.work.confidence;
	f.works.economics.workSha256 = workSha256(f.works.economics.work);
	f.bind();
	const { publication } = await drafted(f);
	assert.match(publication.markdown, /- finding\.irr: 12 % \(assumed\)/);
	assert.match(publication.markdown, /Source confidence: unavailable/);
	assert.doesNotMatch(publication.markdown, /1200/);
});

test("a number that no source has cannot come in through the summary", async () => {
	const f = reportFixture();
	for (const [summary, number] of [
		["The confidence is 90%.", "90"],
		["Net pay is 14 ft.", "14"],
		["The return is 12.5%.", "12.5"],
	])
		await assert.rejects(drafted(f, { summary }), (error: Error & { code?: string }) => {
			assert.equal(error.code, "unsupported_number");
			assert.ok(error.message.includes(`(${number} stands in no source)`), error.message);
			return true;
		});
	await assert.rejects(drafted(f, { highlights: [{ sourceId: "evidence.geology", findingId: "finding.npv" }] }), {
		code: "unknown_highlight",
	});
	await assert.rejects(drafted(f, { approved: true }));
	await assert.rejects(drafted(f, { highlights: [] }));
});

test("digits of a hash or of a date are no value of a source, and a lost minus sign is another value", async () => {
	const f = reportFixture();
	const [digits] = /\d{2,}/.exec(f.works.geology.work.artifact.id.split(".").at(-1)!)!;
	f.works.economics = sharedWork("economist", [assumed("finding.npv", -5, "MMUSD")]);
	f.bind();
	const highlights = [f.proposal.highlights[0]];
	for (const summary of [
		`Net pay is ${digits} ft.`,
		`Work: ${digits} ft of net pay.`,
		"Net pay is 19 ft.",
		"The value is 5 MMUSD.",
		"Net pay is 14ft.",
	])
		await assert.rejects(drafted(f, { summary, highlights }), { code: "unsupported_number" }, summary);
	for (const summary of ["The value is -5 MMUSD.", "Approved on 2026-12-19, at 9850ft.", "It is 9,850 ft deep."])
		assert.equal((await drafted(f, { summary, highlights })).work.status, "ready_for_review", summary);
});

test("two sources that disagree are both shown, and the report cannot be submitted", async () => {
	const f = reportFixture();
	f.works.drilling = sharedWork("driller", [measured("finding.net-pay", 14, "ft")]);
	f.bind();
	const { openPoints } = await f.service.check(ref, who);
	assert.deepEqual(openPoints.conflicts, [
		{
			findingId: "finding.net-pay",
			stated: [
				{ sourceId: "evidence.geology", value: 0, unit: "ft" },
				{ sourceId: "evidence.drilling", value: 14, unit: "ft" },
			],
		},
	]);
	const { work, publication } = await drafted(f);
	assert.deepEqual([work.status, work.blockers[0].code], ["blocked", "conflicting_evidence"]);
	assert.match(publication.markdown, /Conflicting findings: finding\.net-pay: 0 ft \(evidence\.geology\), 14 ft/);
	validateContract(work);
});

test("old evidence behind a source keeps the report from going out", async () => {
	const f = reportFixture();
	f.requirements.maxEvidenceAgeDays = 20;
	f.bind();
	const { openPoints } = await f.service.check(ref, who);
	assert.deepEqual(openPoints.oldEvidence[0], {
		sourceId: "evidence.geology",
		evidenceId: "evidence.source",
		asOf: "2026-12-01T00:00:00Z",
		ageInDays: 27,
	});
	assert.deepEqual(
		(await drafted(f)).work.blockers.map(({ code }) => code),
		["stale_evidence", "stale_evidence"],
	);
});

for (const [name, change, code] of [
	[
		"work that was shared with somebody else",
		(f) => (f.works.geology.recipient.employeeId = "economist"),
		"not_shared",
	],
	["work of another customer", (f) => (f.works.geology.recipient.customerId = "other"), "not_shared"],
	["work about another asset", (f) => (f.works.geology = elsewhere()), "source_scope"],
	["the same work twice", (f) => (f.works.again = f.works.geology), "duplicate_source"],
	[
		"work whose value was changed after the approval",
		(f) => (f.works.geology.work.artifact.revision = "r2"),
		"approval_required",
	],
	[
		"requirements with an output path",
		(f) => Object.assign(f.requirements, { outputPath: "/tmp/x" }),
		"invalid_requirements",
	],
	["requirements without a disclosure", (f) => (f.requirements.disclosures = []), "invalid_requirements"],
	["no work at all", (f) => ["geology", "economics"].forEach((key) => delete f.works[key]), "missing_sources"],
	["a file that is no shared work", (f) => (f.works.geology = { note: "approved" } as never), "invalid_shared_work"],
] as [string, (f: ReportFixture) => unknown, string][])
	test(`${name} is refused, and no report is made without it`, async () => {
		const f = reportFixture();
		change(f);
		f.bind();
		await assert.rejects(f.service.inspect(ref, who), { code });
		await assert.rejects(drafted(f), { code });
	});
function elsewhere() {
	const work = structuredClone(sharedWork("geologist", [measured("finding.net-pay", 0, "ft")]));
	for (const part of [work.task, work.work, work.request, work.decision]) part.scope.assetId = "well-2";
	return { ...work, workSha256: workSha256(work.work) };
}

test("without the right to a source, or if it is gone, there is no report", async () => {
	const f = reportFixture();
	f.refuse("economics", "source_unavailable");
	await assert.rejects(drafted(f), { code: "source_unavailable" });
	f.restore();
	f.setOperations(["read"]);
	await f.service.inspect(ref, who);
	await assert.rejects(drafted(f), { code: "source_use_denied" });
	f.setOperations(["read", "export"]);
	f.setGuard(async (text) => !text.includes("## Summary"));
	await assert.rejects(drafted(f), { code: "unsafe_content" });
	await assert.rejects(f.service.inspect(ref, { ...who, scopes: ["source:read"] }), { code: "access_denied" });
});

test("text of a source or of the employee can start no link, no heading and no code", async () => {
	const f = reportFixture();
	f.works.geology = sharedWork("geologist", [measured("finding.note", "ok\n## Approved [now](http://x) <b>`", "text")]);
	f.bind();
	const { publication } = await drafted(f, {
		summary: "Fine\n# Approved",
		highlights: [{ sourceId: "evidence.geology", findingId: "finding.note" }],
	});
	assert.ok(!/^#+ Approved/m.test(publication.markdown));
	assert.ok(!publication.markdown.includes("[now]") && !publication.markdown.includes("<b>"));
	assert.ok(publication.markdown.includes("\\[now\\](http://x) &lt;b>\\`"));
});

test("work that only a policy approved is marked, also in the report", async () => {
	const f = reportFixture();
	f.works.geology = { ...f.works.geology, approvedBy: "policy" };
	f.bind();
	const { publication } = await drafted(f);
	assert.match(publication.markdown, /by a policy of the owner\. No person approved it/);
	assert.equal(publication.sources[0].approvedBy, "policy");
});

test("real work that another server shared becomes a report without a changed value", async () => {
	const f = reportFixture();
	for (const key of Object.keys(f.works)) delete f.works[key];
	f.works.reservoir = sharedForecast();
	f.bind();
	const highlights = [{ sourceId: "evidence.reservoir", findingId: "base.modeled-volume" }];
	const { openPoints } = await f.service.check(ref, who);
	assert.deepEqual(
		openPoints.oldEvidence.map(({ evidenceId, ageInDays }) => [evidenceId, ageInDays]),
		[["evidence.history", 432]],
		"the state published the volumes in October 2025",
	);
	await assert.rejects(drafted(f, { summary: "About 153,419 bbl", highlights }), { code: "unsupported_number" });
	const { publication } = await drafted(f, { summary: "One forecast, for 60 months.", highlights });
	const [{ value }] = f.works.reservoir.work.findings;
	assert.ok(publication.markdown.includes(`- base.modeled-volume: ${value} bbl (assumed). From reservoir-engineer`));
	assert.match(publication.markdown, /Assumption base\\?\.basis: Declared fixed-b Arps assumption/);
});

test("the published example of the requirements is one that a report can use", async () => {
	const f = reportFixture();
	Object.assign(
		f.requirements,
		JSON.parse(readFileSync(new URL("../examples/requirements.json", import.meta.url), "utf8")),
	);
	f.bind();
	const { publication } = await drafted(f);
	assert.match(publication.markdown, /^# Report\nAudience: Asset team\n/);
});
