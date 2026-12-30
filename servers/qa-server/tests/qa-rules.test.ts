import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import type { BoundSource } from "@shaleyeah/sdk";
import { evaluateQARules, type QAInput, qaProfileSchema } from "../src/qa-rules.js";
import { row, scope } from "./fixtures/qa.js";

const instant = "2026-12-28T00:00:00.000Z";
type Row = ReturnType<typeof row> & { fields: Record<string, { value: unknown; unit: string; basis: string }> };
/** Every kind of rule on one row, and a reference that agrees with it. */
function fixture() {
	const only = row("row.1", { netPay: { value: 0, unit: "ft", basis: "measured" } }) as Row;
	const data = { schemaVersion: "0.1.0", kind: "normalized-qa-data", rows: [only] };
	const source = (id: string, input: unknown = data): BoundSource => {
		const text = typeof input === "string" ? input : JSON.stringify(input);
		const revision = createHash("sha256").update(text).digest("hex");
		const artifact = { id, revision, uri: `urn:sha256:${revision}` };
		const evidence = { id, revision, uri: `urn:fixture:${id}`, asOf: instant };
		return { source: { artifact, evidence, format: "json", units: [] }, text } as unknown as BoundSource;
	};
	const common = {
		revision: "r1",
		sourceId: "source.input",
		severity: "critical",
		repairOwner: "data-owner",
		applicable: true,
	};
	const comparison = { field: "netPay", referenceSourceId: "source.reference", tolerance: 0 };
	const rules = [
		{ ...common, id: "rule.complete", type: "completeness", field: "netPay" },
		{ ...common, id: "rule.correct", type: "correctness", ...comparison },
		{ ...common, id: "rule.units", type: "units", field: "netPay", expectedUnit: "ft" },
		{ ...common, id: "rule.identity", type: "identity", expectedAssetId: "well-1", expectedWellId: "wellbore.1" },
		{ ...common, id: "rule.duplicates", type: "duplication", keys: ["wellId", "period"] },
		{ ...common, id: "rule.fresh", type: "freshness", maxAgeSeconds: 3600 },
		{ ...common, id: "rule.provenance", type: "provenance" },
		{ ...common, id: "rule.conflict", type: "contradiction", ...comparison },
	];
	const profile = { schemaVersion: "0.1.0", id: "qa.normalized", revision: "r1", rules };
	const run = (sources = [source("source.input"), source("source.reference")], unread: QAInput["unread"] = []) =>
		evaluateQARules({ scope, profile: qaProfileSchema.parse(profile), sources, unread, evaluatedAt: instant });
	return { row: only, data, source, profile, run };
}
type Fixture = ReturnType<typeof fixture>;
const comparisons = (result: ReturnType<Fixture["run"]>) =>
	result.results.filter(({ type }) => ["correctness", "contradiction"].includes(type));

test("all eight kinds of rules run on a real zero, and the denominators are explicit", () => {
	const result = fixture().run();
	assert.equal(result.status, "PASS");
	assert.deepEqual(result.counts, {
		total: 8,
		applicable: 8,
		evaluated: 8,
		passed: 8,
		failed: 0,
		untested: 0,
		errors: 0,
		notApplicable: 0,
	});
	assert.deepEqual([result.passRate, result.coverage], [1, 1]);
	assert.equal(result.profile.id, "qa.normalized");
	for (const { status, evidenceIds, repairOwner } of result.results) {
		assert.deepEqual([status, repairOwner], ["PASS", "data-owner"]);
		assert.ok(evidenceIds.length);
	}
	assert.ok(!Object.hasOwn(result, "confidence"));
});

for (const [kind, change, location] of [
	["completeness", (f) => (f.row.fields.netPay.value = null), "/rows/0/fields/netPay/value"],
	["correctness", (f) => (f.row.fields.netPay.value = 10), "/rows/0/fields/netPay/value"],
	["units", (f) => (f.row.fields.netPay.unit = "m"), "/rows/0/fields/netPay/unit"],
	["identity", (f) => (f.row.wellId = "wellbore.other"), "/rows/0/wellId"],
	["duplication", (f) => f.data.rows.push({ ...structuredClone(f.row), id: "row.2" }), "/rows/1"],
	["freshness", (f) => (f.row.asOf = "2026-12-27T00:00:00.000Z"), "/rows/0/asOf"],
	["contradiction", (f) => (f.row.fields.netPay.value = 25), "/rows/0/fields/netPay/value"],
] as [string, (f: Fixture) => unknown, string][])
	test(`${kind}: a defect is found, and its place in the file is named`, () => {
		const f = fixture();
		const reference = f.source("source.reference");
		change(f);
		const result = f.run([f.source("source.input"), reference]);
		const found = result.results.find(({ type }) => type === kind);
		assert.equal(found?.status, "FAIL");
		assert.equal(found.defects[0].location, location);
		assert.deepEqual(found.untestedRows, []);
		assert.ok(found.defects[0].reason);
		assert.equal(result.status, "FAIL");
		assert.ok(result.passRate !== null && result.passRate < 1);
	});

test("a file that nobody could read leaves its rules untested, and never passed", () => {
	const f = fixture();
	const nothing = f.run([]);
	assert.deepEqual([nothing.status, nothing.passRate, nothing.coverage], ["UNTESTED", null, 0]);
	assert.equal(nothing.counts.untested, 8);
	const partial = f.run([f.source("source.input")], [{ id: "source.reference", code: "source_unavailable" }]);
	assert.deepEqual([partial.status, partial.counts.untested], ["UNTESTED", 2]);
	assert.ok(comparisons(partial).every(({ reason }) => reason === "reference_unavailable"));
});

test("a file that is not the approved one fails the check of its origin, and is not checked for anything else", () => {
	const f = fixture();
	const { results, status } = f.run([], [{ id: "source.input", code: "revision_mismatch" }]);
	assert.equal(status, "FAIL");
	for (const { type, status, reason } of results)
		assert.deepEqual([status, reason], [type === "provenance" ? "FAIL" : "ERROR", "not_the_approved_revision"]);
});

test("a file that breaks its format, or holds no rows that can be checked, is an error and no defect of the data", () => {
	const f = fixture();
	assert.equal(f.run([], [{ id: "source.input", code: "conflicting_evidence" }]).status, "ERROR");
	assert.equal(f.run([f.source("source.input", { kind: "something-else" })]).status, "ERROR");
});

test("a comparison needs the same well and period, and the same kind of value", () => {
	const f = fixture();
	for (const key of ["assetId", "wellId", "period"] as const) delete (f.row as Partial<Row>)[key];
	assert.ok(comparisons(f.run()).every(({ status }) => status === "UNTESTED"));
	const other = fixture();
	const reference = other.source("source.reference");
	other.row.fields.netPay.basis = "assumed";
	const [first] = comparisons(other.run([other.source("source.input"), reference]));
	assert.deepEqual(
		[first.status, first.untestedRows[0].reason, first.untestedRows[0].observed, first.untestedRows[0].reference],
		["UNTESTED", "comparison_basis_requires_review", "assumed", "measured"],
	);
});

test("a comparison across two units is a defect, and no difference is computed", () => {
	const f = fixture();
	const reference = f.source("source.reference");
	f.row.fields.netPay = { value: 0, unit: "m", basis: "measured" };
	const [first] = comparisons(f.run([f.source("source.input"), reference]));
	assert.deepEqual(first.defects, [
		{
			location: "/rows/0/fields/netPay/unit",
			wellId: "wellbore.1",
			reason: "comparison_unit_mismatch",
			observed: "m",
			reference: "ft",
		},
	]);
});

test("a reference with two rows for one well and period, or with no value, proves nothing", () => {
	const f = fixture();
	const input = f.source("source.input");
	const twice = f.source("source.reference", { ...f.data, rows: [f.row, { ...f.row, id: "row.2" }] });
	const without = f.source("source.reference", { ...f.data, rows: [{ ...f.row, fields: {} }] });
	for (const [reference, reason] of [
		[twice, "reference_identity_missing_or_ambiguous"],
		[without, "comparison_observation_missing"],
	] as const) {
		const [first] = comparisons(f.run([input, reference]));
		assert.deepEqual([first.status, first.defects, first.untestedRows[0].reason], ["UNTESTED", [], reason]);
	}
});

test("without rules, without rows or with rules that do not apply, there is no success and no invented rate", () => {
	const f = fixture();
	f.profile.rules = [];
	assert.deepEqual([f.run().status, f.run().passRate], ["UNTESTED", null]);
	const excluded = fixture();
	for (const rule of excluded.profile.rules) rule.applicable = false;
	assert.deepEqual([excluded.run().status, excluded.run().coverage], ["NOT_APPLICABLE", null]);
	const empty = fixture();
	empty.data.rows = [];
	assert.deepEqual([empty.run().status, empty.run().results[0].reason], ["UNTESTED", "no_observations"]);
	const keyless = fixture();
	delete (keyless.row as Partial<Row>).period;
	assert.equal(keyless.run().results.find(({ type }) => type === "duplication")?.status, "UNTESTED");
});

test("a defect stays a defect beside rows that cannot be compared, and the coverage says so", () => {
	const f = fixture();
	const reference = f.source("source.reference");
	f.profile.rules = f.profile.rules.filter((rule) => rule.type === "correctness");
	f.row.fields.netPay.value = 10;
	f.data.rows.push({ ...structuredClone(f.row), id: "row.2", wellId: "wellbore.missing" });
	const result = f.run([f.source("source.input"), reference]);
	assert.deepEqual([result.status, result.counts.failed, result.coverage], ["FAIL", 1, 0]);
	assert.deepEqual(result.results[0].rowCounts, { total: 2, evaluated: 1, passed: 0, failed: 1, untested: 1 });
	const { defects, untestedRows } = result.results[0];
	assert.deepEqual([defects.length, untestedRows.length], [1, 1], "a row that nobody could check is no defect");
	assert.equal(untestedRows[0].wellId, "wellbore.missing");
});

test("the difference is exact, and words have none", () => {
	const f = fixture();
	f.row.fields.netPay.value = 0.3;
	const reference = f.source("source.reference");
	f.row.fields.netPay.value = 0.1;
	const [first] = comparisons(f.run([f.source("source.input"), reference]));
	const { difference, tolerance, overTolerance } = first.defects[0];
	assert.deepEqual([difference, tolerance, overTolerance], [0.2, 0, 0.2]);
	f.row.fields.netPay.value = "sand";
	const [words] = comparisons(f.run([f.source("source.input"), reference]));
	assert.deepEqual([words.defects[0].observed, words.defects[0].difference], ["sand", undefined]);
});

test("only a hundred places are listed, and the counts are of all rows", () => {
	const f = fixture();
	const reference = f.source("source.reference");
	f.profile.rules = f.profile.rules.filter((rule) => rule.type === "correctness");
	f.row.fields.netPay.value = 5;
	f.data.rows = Array.from({ length: 500 }, (_, index) => ({ ...structuredClone(f.row), id: `row.${index}` }));
	const [only] = f.run([f.source("source.input"), reference]).results;
	assert.deepEqual([only.rowCounts.failed, only.defects.length, only.omittedDefects], [500, 100, 400]);
});

test("rules are data: code, an unknown kind, another version or the same rule twice is refused", () => {
	const { profile } = fixture();
	const [first] = profile.rules;
	for (const wrong of [
		{ ...profile, script: "process.exit(0)" },
		{ ...profile, schemaVersion: "99.0.0" },
		{ ...profile, rules: [{ ...first, type: "script", code: "approve()" }] },
		{ ...profile, rules: [{ ...first, field: "__proto__" }] },
		{ ...profile, rules: [first, first] },
		{ ...profile, sources: [{ sourceId: "source.input" }, { sourceId: "source.input" }] },
		{ ...profile, sources: [{ sourceId: "source.input", script: "approve()" }] },
	])
		assert.equal(qaProfileSchema.safeParse(wrong).success, false);
});
