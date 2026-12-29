import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { BoundSource } from "@shaleyeah/sdk";
import { decodeQAData, type SourceMapping } from "../src/qa-data.js";
import { PUBLISHED, scope, WELLS } from "./fixtures/qa.js";

const original = JSON.parse(readFileSync(new URL("fixtures/work.json", import.meta.url), "utf8"));
const recipient = { customerId: original.scope.customerId, assetId: original.scope.assetId };
const json = (value: unknown) =>
	({ source: { format: "json", units: [] }, text: JSON.stringify(value) }) as unknown as BoundSource;
const table = (text: string, units = WELLS.units) =>
	({ source: { format: "csv", units }, text }) as unknown as BoundSource;
const wells = WELLS.mapping as SourceMapping;

test("a work product becomes one row: a real zero, an unknown and an assumption stay what they are", () => {
	const work = structuredClone(original);
	work.findings[0].value = 0;
	const { rows, locate } = decodeQAData(json(work), recipient);
	const [{ fields, ...only }] = rows;
	const [first, second, third] = work.findings;
	assert.equal(fields[first.id].value, 0);
	assert.equal(fields[third.id].value, null);
	assert.equal(fields[second.id].basis, "assumed");
	assert.deepEqual(fields[second.id].assumptionIds, second.assumptionIds);
	assert.deepEqual([only.assetId, only.wellId, only.period], [work.scope.assetId, undefined, undefined]);
	assert.equal(locate(0, `/fields/${first.id}/unit`), "/findings/0/unit");
	assert.equal(locate(0, "/fields/finding.absent/value"), "/findings");
	assert.equal(locate(0, "/wellId"), "/findings", "a well that no finding states has no place");
	assert.equal(locate(0, ""), "/findings");
});

test("the well and the period come only from the measured findings that the rules name", () => {
	const work = structuredClone(original);
	const stated = { basis: "measured", unit: "not_applicable", evidenceIds: [work.evidence[0].id], assumptionIds: [] };
	work.findings.push({ id: "finding.well", value: "wellbore.1", ...stated });
	work.findings.push({ id: "finding.period", value: "2026-10", ...stated });
	const mapping = { sourceId: "any", wellIdFinding: "finding.well", periodFinding: "finding.period" };
	const { rows, locate } = decodeQAData(json(work), recipient, mapping);
	assert.deepEqual([rows[0].wellId, rows[0].period, rows[0].asOf], ["wellbore.1", "2026-10", work.evidence[0].asOf]);
	assert.equal(locate(0, "/wellId"), `/findings/${work.findings.length - 2}/value`);
	assert.equal(locate(0, "/asOf"), "/evidence/0/asOf");
	assert.equal(locate(0, "/assetId"), "/scope/assetId");
});

test("a table is read by the columns that the rules name: numbers, units, and an empty cell as unknown", () => {
	const { rows, locate } = decodeQAData(table(WELLS.text), scope, wells);
	assert.deepEqual(rows, [
		{
			id: "record.1",
			assetId: "well-1",
			wellId: "608111111111",
			period: "current",
			asOf: "2026-12-28",
			fields: { totalDepth: { value: 24010, unit: "ft", basis: "measured" } },
		},
		{
			id: "record.2",
			assetId: "well-1",
			wellId: "608122222222",
			period: "current",
			asOf: "2026-12-28",
			fields: { totalDepth: { value: null, unit: "ft", basis: "unknown" } },
		},
	]);
	assert.equal(locate(1, "/fields/totalDepth/value"), "/records/2/TD_FT");
	assert.equal(locate(1, "/wellId"), "/records/2/API");
	assert.equal(locate(1, "/period"), "/records/2", "a constant stands in no column");
	assert.equal(locate(1, ""), "/records/2");
});

test("text in a column with a unit is unknown, and stays visible", () => {
	const [first] = decodeQAData(table("API,TD_FT,AS_OF\n1,*****,2026-12-28\n"), scope, wells).rows;
	assert.deepEqual(first.fields.totalDepth, { value: "*****", unit: "ft", basis: "unknown" });
});

test("a cell that is no number stays text, and a column without a declared unit has none", () => {
	const [first] = decodeQAData(table("API,TD_FT,AS_OF\n1,about 5,\n", []), scope, wells).rows;
	assert.deepEqual(first.fields.totalDepth, { value: "about 5", unit: undefined, basis: "measured" });
	assert.equal(Object.hasOwn(first, "asOf"), false, "an empty date is no date");
	const [published] = decodeQAData(
		table(PUBLISHED.text, PUBLISHED.units),
		scope,
		PUBLISHED.mapping as SourceMapping,
	).rows;
	assert.equal(published.fields.totalDepth.value, 24100);
});

for (const [name, source, mapping] of [
	["a table without a description of its columns", table(WELLS.text), undefined],
	["a table whose description names findings", table(WELLS.text), { sourceId: "evidence.wells" }],
	["a table without a column that the rules name", table("API,AS_OF\n1,2026-12-28\n"), wells],
	["a table with too many rows", table(`API,TD_FT,AS_OF\n${"1,2,3\n".repeat(10_001)}`), wells],
	["a JSON file that the rules describe as a table", json(original), wells],
	["a record of another contract version", json({ ...original, contractVersion: "99.0.0" }), undefined],
	["another customer's record", json({ ...original, scope: { ...original.scope, customerId: "other" } }), undefined],
	["a record that is no work product", json({ kind: "something-else" }), undefined],
	["text that is no JSON", { ...json(null), text: "~Version\nVERS. 2.0" }, undefined],
] as [string, BoundSource, SourceMapping | undefined][])
	test(`${name} is refused`, () => {
		assert.throws(() => decodeQAData(source, recipient, mapping));
	});
