import assert from "node:assert/strict";
import { test } from "node:test";
import type { ConfiguredSource } from "@shaleyeah/contracts";
import { csvFormat, jsonFormat, lasFormat } from "../src/index.js";

const source = { format: "las", units: [{ field: "DEPT", unit: "FT", origin: "header" }] } as ConfiguredSource;
const las =
	"# controlled transport fixture\n~Version\nVERS. 2.0 : version\nWRAP. NO : wrap\n~Well\nWELL. demo\n~Curve\nDEPT.FT : depth\nGR.GAPI : gamma\n~ASCII\nDEPT GR\n0 12\n1 13\n";
test("LAS validation reports header units, preserves zero and does not reinterpret domain values", () => {
	assert.deepEqual(lasFormat.inspect(Buffer.from(las), source), [
		{ field: "DEPT", unit: "FT", origin: "header" },
		{ field: "GR", unit: "GAPI", origin: "header" },
	]);
	assert.deepEqual(lasFormat.parserRef, { id: "las-shape", version: "0.2.0" });
});
test("LAS 1.2, wrapped logs and a curve without a unit are accepted as they are", () => {
	const inspect = (text: string) => lasFormat.inspect(Buffer.from(text), source);
	const units = inspect(las);
	assert.deepEqual(inspect(las.replace("2.0", "1.2")), units);
	assert.deepEqual(inspect(las.replace("2.0", "1.20")), units);
	const wrapped = las.replace("NO", "YES").replace("0 12\n1 13\n", "0\n12\n1\n13\n");
	assert.deepEqual(inspect(wrapped), units);
	assert.throws(() => inspect(wrapped.replace("13\n", "")), /Invalid LAS row/, "a cut depth");
	assert.deepEqual(inspect(las.replace("GR.GAPI", "GR.")), [units[0]]);
});
test("unsupported, malformed and unit-conflicting LAS fails before domain processing", () => {
	for (const text of [
		las.replace("2.0", "3.0"),
		las.replace("NO", "MAYBE"),
		las.replace("~Well", "~Other"),
		las.replace("GR.GAPI", "GR"),
		las.replace("GR.GAPI", "DEPT.GAPI"),
		las.replace("0 12", "0 bad"),
		las.replace("0 12", "0"),
		las.replace("~ASCII", "~Other"),
		las.replace("DEPT.FT", "DEPT.M"),
		`${las}\0`,
	])
		assert.throws(() => lasFormat.inspect(Buffer.from(text), source));
	assert.throws(() => lasFormat.inspect(Uint8Array.from([255]), source));
});
test("CSV requires declared field units and valid bounded quoted records without numeric coercion", () => {
	const csv = {
		...source,
		format: "csv",
		units: [{ field: "DEPTH", unit: "FT", origin: "operator-declared" }],
	} as ConfiguredSource;
	assert.equal(csvFormat.inspect(Buffer.from('DEPTH,NOTE\n0,"quoted, value"\n'), csv)[0].unit, "FT");
	for (const text of [
		"DEPTH,NOTE\n",
		"DEPTH,DEPTH\n0,1\n",
		",NOTE\n0,ok\n",
		'DEPTH,NOTE\n0,"unfinished\n',
		"DEPTH,NOTE\n0,ok,extra\n",
		"OTHER,NOTE\n0,ok\n",
	])
		assert.throws(() => csvFormat.inspect(Buffer.from(text), csv));
	assert.throws(() => csvFormat.inspect(Buffer.from("DEPTH,NOTE\n0,ok\n"), { ...csv, units: source.units }));
});

test("JSON accepts large lists and allowed depth, and finds unit fields inside lists", () => {
	const units = [{ field: "rows.depth", unit: "FT", origin: "api-metadata" as const }];
	const json = { ...source, format: "json", units } as unknown as ConfiguredSource;
	const inspect = (value: unknown, declared = json) => jsonFormat.inspect(Buffer.from(JSON.stringify(value)), declared);
	const rows = Array.from({ length: 300_000 }, (_, depth) => ({ depth }));
	assert.deepEqual(inspect({ rows }), units);
	const nested = (levels: number): unknown => (levels ? [nested(levels - 1)] : 0);
	const anyShape = { ...json, units: [] };
	assert.deepEqual(inspect(nested(64), anyShape), []);
	assert.throws(() => inspect(nested(65), anyShape), /nested too deeply/);
	assert.throws(() => inspect({ rows: [{ other: 1 }] }));
	assert.throws(() => inspect({ rows }, { ...json, units: [{ ...units[0], origin: "header" }] }));
});
