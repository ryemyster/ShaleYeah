import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { test } from "node:test";
import {
	buildDevelopmentPacket,
	reconcileDevelopment,
	validateDevelopmentCitation,
} from "../src/development-packet.js";

const oracle = JSON.parse(fs.readFileSync(new URL("./fixtures/source-oracles.json", import.meta.url), "utf8"));
const labels = JSON.parse(fs.readFileSync(new URL("./fixtures/case-labels.json", import.meta.url), "utf8"));
const base = () => structuredClone(oracle);

function changed(label: (typeof labels)[number]) {
	const value = base();
	for (const change of label.changes) {
		let target = value;
		for (const part of change.path.slice(0, -1)) target = target[part];
		target[change.path.at(-1)] = structuredClone(change.value);
	}
	return value;
}
function citation(doc: (typeof oracle.corpus.documents)[number]) {
	const section = doc.sections[0];
	const bytes = Buffer.from(section.text, "utf8");
	return {
		evidenceRef: doc.evidenceRef,
		sectionId: section.sectionId,
		startByte: 0,
		endByte: bytes.byteLength,
		quote: section.text,
		sha256: createHash("sha256").update(bytes).digest("hex"),
	};
}
function proposal(f: ReturnType<typeof base>) {
	return {
		version: "0.1.0",
		summary: "Compare supplied development alternatives and reported actuals for owner review",
		observations: f.plan.questions.map((q: { id: string }) => ({
			observationRef: { id: `observation.${q.id}`, revision: "r1" },
			questionId: q.id,
			kind: "question",
			statement: "Review the supplied constraints, quote assumptions and unreported actuals; no execution authority.",
			citations: f.corpus.documents.map(citation),
		})),
	};
}

test("creates constrained alternatives, precedence path, phase spans and exact quoted cost from supplied inputs", () => {
	const f = base();
	const packet = reconcileDevelopment(f.plan, f.corpus, f.policy);
	assert.deepEqual(packet.exceptions, []);
	assert.equal(packet.status, "ready-for-review");
	assert.equal(packet.scenarios.length, 2);
	for (const [index, scenario] of packet.scenarios.entries()) {
		const expected = f.expected.scenarios[index];
		assert.equal(scenario.optionRef.id, expected.optionId);
		assert.equal(scenario.status, expected.status);
		assert.equal(scenario.precedenceLowerBoundDays, f.expected.precedenceLowerBoundDays);
		assert.deepEqual(scenario.precedenceCriticalPathActivityIds, f.expected.precedenceCriticalPath);
		assert.deepEqual(
			scenario.activities.map((r) => r.startDayExact),
			expected.startDays,
		);
		assert.deepEqual(
			scenario.activities.map((r) => r.finishDayExact),
			expected.finishDays,
		);
		assert.equal(scenario.finishDayExact, expected.finishDayExact);
		assert.deepEqual(
			scenario.phases.map((r) => r.spanDaysExact),
			expected.phaseSpansDays,
		);
		assert.equal(scenario.milestones[0].activityId, "D");
		assert.equal(scenario.milestones[0].finishDayExact, expected.finishDayExact);
		assert.deepEqual(
			scenario.costs.lines.map((r) => r.amountExact),
			expected.lineAmountsExact,
		);
		assert.equal(scenario.costs.totalExact, expected.totalExact);
		assert.equal(scenario.costs.totalCents, expected.totalCents);
	}
	assert.equal(packet.operationalApproval, false);
	assert.equal(packet.capitalApproval, false);
	assert.equal(packet.professionalAcceptance, false);
	assert.equal(packet.adoptedPlan, false);
});

for (const label of labels.filter((row: (typeof labels)[number]) => row.expectedStatus === "passed")) {
	test(`independent frozen planning case: ${label.id}`, () => {
		const f = changed(label);
		const packet = reconcileDevelopment(f.plan, f.corpus, f.policy);
		assert.deepEqual(packet.exceptions, [], label.id);
		assert.equal(packet.status, "ready-for-review");
		if (label.expected.finishDays)
			assert.deepEqual(
				packet.scenarios.map((r) => r.finishDayExact),
				label.expected.finishDays,
			);
		if (label.expected.totals)
			assert.deepEqual(
				packet.scenarios.map((r) => r.costs.totalExact),
				label.expected.totals,
			);
		if (label.expected.statuses)
			assert.deepEqual(
				packet.scenarios.map((r) => r.status),
				label.expected.statuses,
			);
		if (label.expected.excess)
			assert.deepEqual(
				packet.scenarios.map((r) => r.costs.excessExact),
				label.expected.excess,
			);
		if (label.id === "edge_optional_reports_unreported") {
			assert.ok(packet.progress.metrics.every((r) => r.valueExact === null && r.state === "unreported"));
		}
		assert.equal(packet.capitalApproval, false);
	});
}

for (const label of labels.filter((row: (typeof labels)[number]) => row.exceptionCodes.length)) {
	test(`frozen missing/conflicting input remains explicit: ${label.id}`, () => {
		const f = changed(label);
		if (label.parseError) {
			assert.throws(() => reconcileDevelopment(f.plan, f.corpus, f.policy), /invalid_inputs/);
			return;
		}
		const packet = reconcileDevelopment(f.plan, f.corpus, f.policy);
		for (const code of label.exceptionCodes)
			assert.ok(
				packet.exceptions.some((r) => r.code === code),
				`${label.id}: missing ${code}`,
			);
		assert.equal(packet.status, "needs-input");
	});
}

test("reported zero progress/cost/safety/quality differs from missing actuals and compliance", () => {
	const f = base();
	const packet = reconcileDevelopment(f.plan, f.corpus, f.policy);
	const zero = packet.progress.activities.find((r) => r.activityId === "B");
	const missing = packet.progress.activities.find((r) => r.activityId === "C");
	assert.equal(zero?.reportedPercentExact, "0/1");
	assert.equal(zero?.reportedCostExact, "0/1");
	assert.equal(missing?.reportedPercentExact, null);
	assert.equal(missing?.reportedCostExact, null);
	assert.equal(packet.progress.knownReportedCostSubtotalExact, "200/1");
	assert.equal(packet.progress.completeActualCostExact, null);
	assert.equal(packet.progress.metrics.find((r) => r.metricId === "safety-incidents")?.valueExact, "0/1");
	assert.equal(packet.progress.metrics.find((r) => r.metricId === "quality-rework")?.valueExact, "0/1");
	assert.equal(packet.progress.metrics.find((r) => r.metricId === "compliance-status")?.valueExact, null);
	assert.equal(packet.progress.metrics.find((r) => r.metricId === "well-success")?.valueExact, null);
});

test("binds original UTF-8 witnesses and required question coverage", () => {
	const f = base();
	const p = proposal(f);
	const packet = buildDevelopmentPacket(f.plan, f.corpus, f.policy, p);
	assert.equal(packet.status, "ready-for-review");
	const c = citation(f.corpus.documents[0]);
	assert.ok(Buffer.byteLength(c.quote) > c.quote.length);
	assert.deepEqual(validateDevelopmentCitation(f.corpus, c), c);
	assert.throws(() => validateDevelopmentCitation(f.corpus, { ...c, startByte: 3 }), /invalid_citation/);
	assert.throws(() => validateDevelopmentCitation(f.corpus, { ...c, quote: "Capital authorized" }), /invalid_citation/);
	p.observations[0].citations = [];
	assert.ok(
		buildDevelopmentPacket(f.plan, f.corpus, f.policy, p).exceptions.some(
			(r) => r.code === "missing_question_coverage",
		),
	);
});

test("missing quoted scope cannot become zero; extra authority and arbitrary output paths are rejected", () => {
	const f = base();
	f.corpus.rates = [];
	const packet = reconcileDevelopment(f.plan, f.corpus, f.policy);
	assert.ok(packet.scenarios.every((r) => r.costs.totalExact === null));
	assert.ok(packet.exceptions.some((r) => r.code === "missing_rate"));
	assert.throws(
		() => reconcileDevelopment({ ...f.plan, operationalApproval: true }, f.corpus, f.policy),
		/invalid_inputs/,
	);
	assert.throws(
		() => reconcileDevelopment({ ...f.plan, outputPath: "/tmp/arbitrary-model-output" }, f.corpus, f.policy),
		/invalid_inputs/,
	);
	const duplicate = base();
	duplicate.corpus.documents.push(structuredClone(duplicate.corpus.documents[0]));
	assert.ok(
		reconcileDevelopment(duplicate.plan, duplicate.corpus, duplicate.policy).exceptions.some(
			(r) => r.code === "duplicate_evidence",
		),
	);
});

test("the original source/case bytes remain the pre-implementation frozen inputs", () => {
	const freeze = JSON.parse(fs.readFileSync(new URL("./fixtures/label-freeze.json", import.meta.url), "utf8"));
	for (const name of ["source-oracles.json", "case-labels.json"])
		assert.equal(
			createHash("sha256")
				.update(fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url)))
				.digest("hex"),
			freeze.sha256[`fixtures/${name}`],
		);
	assert.equal(labels.length, 46);
	assert.equal(freeze.professionalAcceptance, false);
	assert.equal(freeze.promotionAllowed, false);
});

test("invalid linked inputs defer without evaluating missing rate/demand links or unsupported calendars", () => {
	const f = base();
	f.plan.activities[1].resourceDemands = [];
	const missingLink = reconcileDevelopment(f.plan, f.corpus, f.policy);
	assert.equal(missingLink.status, "needs-input");
	assert.ok(missingLink.exceptions.some((r) => r.code === "rate_unit_mismatch"));
	assert.ok(missingLink.scenarios.every((r) => r.costs.totalExact === null));
	f.plan.calendar.unit = "working-day";
	const unknownCalendar = reconcileDevelopment(f.plan, f.corpus, f.policy);
	assert.equal(unknownCalendar.progress.asOfDayExact, null);
	assert.equal(unknownCalendar.progress.knownReportedCostSubtotalExact, null);
});

test("a required quoted activity outside the selected option cannot yield a feasible complete-cost claim", () => {
	const f = base();
	f.plan.options[0].activityIds = ["A"];
	f.plan.options[0].priorityActivityIds = ["A"];
	f.plan.options[0].constraintIds = [];
	Object.assign(f.policy.requirements[0], {
		requiredActivityIds: ["A"],
		requiredPhaseIds: ["preparation"],
		requiredWellRefs: [],
		requiredConstraintIds: [],
		requiredRateIds: ["rate-B", "overhead"],
	});
	const packet = reconcileDevelopment(f.plan, f.corpus, f.policy);
	assert.equal(packet.status, "needs-input");
	assert.ok(packet.exceptions.some((r) => r.code === "rate_scope_mismatch"));
});

test("deviation comparisons distinguish known date/cost differences from unreported or incomplete work", () => {
	const f = base();
	const packet = reconcileDevelopment(f.plan, f.corpus, f.policy);
	for (const comparison of packet.progress.scenarioComparisons) {
		const complete = comparison.activities.find((r) => r.activityId === "A");
		const zero = comparison.activities.find((r) => r.activityId === "B");
		assert.equal(complete?.startVarianceDaysExact, "0/1");
		assert.equal(complete?.finishVarianceDaysExact, "0/1");
		assert.equal(complete?.completedQuotedCostVarianceExact, "0/1");
		assert.equal(zero?.startVarianceDaysExact, null);
		assert.equal(zero?.finishVarianceDaysExact, null);
		assert.equal(zero?.completedQuotedCostVarianceExact, null);
	}
	f.plan.asOfDate = "2026-11-25";
	f.corpus.progress.asOfDate = "2026-11-25";
	for (const row of [...f.corpus.progress.activities, ...f.corpus.progress.metrics]) row.asOfDate = "2026-11-25";
	f.corpus.progress.activities[0].actualFinishDay = "3";
	f.corpus.progress.activities[0].reportedCost = "250";
	const delayed = reconcileDevelopment(f.plan, f.corpus, f.policy);
	assert.deepEqual(delayed.exceptions, []);
	for (const comparison of delayed.progress.scenarioComparisons) {
		const complete = comparison.activities.find((r) => r.activityId === "A");
		assert.equal(complete?.finishVarianceDaysExact, "1/1");
		assert.equal(complete?.completedQuotedCostVarianceExact, "50/1");
	}
});

test("a reported finish with incomplete reported progress requests a corrected report", () => {
	const f = base();
	f.corpus.progress.activities[0].reportedPercent = "50";
	const packet = reconcileDevelopment(f.plan, f.corpus, f.policy);
	assert.equal(packet.status, "needs-input");
	assert.ok(packet.exceptions.some((r) => r.code === "inconsistent_actual_report"));
});

test("oversized calendar work is rejected with a typed limit rather than consuming an unbounded synchronous call", () => {
	const f = base();
	f.plan.horizonDays = "256";
	for (const constraint of f.corpus.constraints) constraint.notAfterDay = "256";
	for (const set of f.corpus.resourceSets)
		set.resources[0].windows = Array.from({ length: 256 }, (_, index) => ({
			startDay: String(index),
			endDay: String(index + 1),
			capacity: 0,
		}));
	assert.throws(() => reconcileDevelopment(f.plan, f.corpus, f.policy), /planning_limit/);
});
