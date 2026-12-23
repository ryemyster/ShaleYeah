import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { SourceUnit } from "@shaleyeah/contracts";
import { dlisFormat, segyFormat, witsmlFormat } from "../src/geology/index.js";
import { described, refused, sample } from "./support/geology.js";

const expected = JSON.parse(readFileSync(new URL("fixtures/geology/expected-logs.json", import.meta.url), "utf8"));
const near = (actual: number, wanted: number) =>
	assert.ok(Math.abs(actual - wanted) < 1e-4, `${actual} is not ${wanted}`);
const changed = (name: string, edit: (bytes: Buffer) => unknown) => {
	const bytes = Buffer.from(sample(name));
	const result = edit(bytes);
	return Buffer.isBuffer(result) ? result : bytes;
};

test("DLIS frames, channels, units and values agree with dlisio", () => {
	const { kind, layers, notRead } = described(dlisFormat, sample("log.dlis"));
	assert.deepEqual([kind, notRead], ["log", []]);
	assert.deepEqual(
		layers.map(({ name }) => name),
		["1/MAIN", "1/SLOW"],
	);
	for (const layer of layers) {
		const wanted = expected["log.dlis"][layer.name.slice(2)];
		assert.equal(layer.rows, wanted.rows);
		assert.equal(layer.facts?.well, wanted.well);
		assert.equal(layer.facts?.company, wanted.company);
		assert.equal(layer.facts?.indexType, wanted.indexType);
		assert.deepEqual(
			layer.fields.map(({ name, unit }) => ({ name, unit })),
			wanted.channels.map(({ name, unit }: { name: string; unit: string | null }) => ({ name, unit })),
		);
		for (const [index, { numbers, size }] of wanted.channels.entries()) {
			const { type, statistics } = layer.fields[index];
			assert.equal(type, size > 1 ? "binary" : "number", "an array of values is counted and not summarised");
			if (statistics)
				[statistics.min, statistics.max, statistics.mean].forEach((value, at) => {
					near(value, numbers[at]);
				});
		}
	}
});

test("damaged DLIS files are refused, and encrypted records are named", () => {
	refused(dlisFormat, "not a log at all", /not a DLIS file/);
	refused(
		dlisFormat,
		changed("log.dlis", (bytes) => bytes.subarray(0, -30)),
		/damaged|cut short/,
	);
	refused(
		dlisFormat,
		changed("log.dlis", (bytes) => bytes.writeUInt16BE(3, 80)),
		/damaged/,
	);
	refused(
		dlisFormat,
		changed("log.dlis", (bytes) => bytes.writeUInt16BE(5, 84)),
		/damaged/,
	);
	const hidden = changed("log.dlis", (bytes) => {
		// The record after the file header is the origin. Mark it as encrypted.
		const second = 80 + bytes.readUInt16BE(80);
		bytes[second + 6] |= 0x10;
	});
	const found = described(dlisFormat, hidden);
	assert.deepEqual(found.notRead, ["encrypted records: 1"]);
	assert.equal(found.layers[0].facts?.well, null, "what was hidden is unknown");
});

test("SEG-Y headers agree with segyio, for IBM and IEEE samples", () => {
	for (const [name, sampleFormat] of [
		["survey.segy", "IBM float"],
		["survey-ieee.segy", "IEEE float"],
	]) {
		const wanted = expected[name];
		const { kind, layers, notRead } = described(segyFormat, sample(name));
		const [traces] = layers;
		assert.deepEqual([kind, notRead, traces.rows], ["seismic", ["recorded samples"], wanted.traces]);
		assert.equal(traces.facts?.samplesPerTrace, wanted.samples);
		assert.equal(traces.facts?.sampleIntervalMicroseconds, wanted.interval);
		assert.equal(traces.facts?.sampleFormat, sampleFormat);
		assert.match(String(traces.facts?.textHeader), /INVENTED SURVEY FOR TESTS[\s\S]*TEST GRID ZONE 13N, METRES/);
		assert.equal(String(traces.facts?.textHeader).split("\n").length, 2, "empty lines are left out");
		const field = (id: string) => traces.fields.find((item) => item.name === id);
		assert.deepEqual([field("inline")?.statistics?.min, field("inline")?.statistics?.max], wanted.inlines);
		assert.deepEqual([field("crossline")?.statistics?.min, field("crossline")?.statistics?.max], wanted.crosslines);
		assert.deepEqual([field("x")?.unit, field("y")?.unit, field("inline")?.unit], ["m", "m", null]);
		const { crs, extent } = traces.positions ?? {};
		assert.equal(crs, null, "SEG-Y names its reference system only in free text");
		[extent?.minX, extent?.minY, extent?.maxX, extent?.maxY].forEach((edge, at) => {
			near(Number(edge), wanted.extent[at]);
		});
	}
});

test("damaged and unusual SEG-Y files", () => {
	const at = (offset: number, value: number) => (bytes: Buffer) => bytes.writeInt16BE(value, offset);
	refused(segyFormat, "short", /not a SEG-Y file/);
	refused(segyFormat, changed("survey.segy", at(3224, 4)), /format is unknown/);
	refused(segyFormat, changed("survey.segy", at(3220, 0)), /not complete/);
	refused(
		segyFormat,
		changed("survey.segy", (bytes) => bytes.subarray(0, -10)),
		/cut short/,
	);
	const wrongLength = described(segyFormat, changed("survey.segy", at(3600 + 114, 9999)));
	assert.equal(wrongLength.layers[0].rows, 15, "the file's size shows that this trace header is wrong");
	const shorter = changed("survey.segy", (bytes) => {
		bytes.writeInt16BE(20, bytes.length - 340 + 114);
		return bytes.subarray(0, -20);
	});
	assert.equal(described(segyFormat, shorter).layers[0].rows, 15, "traces may differ in length");
	refused(
		segyFormat,
		changed("survey.segy", (bytes) => bytes.subarray(0, 3600 + 340 + 100)),
		/cut short/,
	);
	const [degrees] = described(
		segyFormat,
		changed("survey.segy", (bytes) => {
			for (let trace = 3600; trace < bytes.length; trace += 340) bytes.writeInt16BE(3, trace + 88);
		}),
	).layers;
	assert.equal(degrees.fields.find(({ name }) => name === "x")?.unit, "degrees");
	const [mixed] = described(segyFormat, changed("survey.segy", at(3600 + 88, 3))).layers;
	assert.equal(mixed.fields.find(({ name }) => name === "x")?.unit, null, "traces that disagree leave the unit open");
	const [unplaced] = described(
		segyFormat,
		changed("survey.segy", (bytes) => bytes.fill(0, 3600 + 180, 3600 + 188)),
	).layers;
	assert.equal(unplaced.positions?.empty, 1, "a trace at 0, 0 has no position");
});

test("WITSML logs keep their units and gaps, and only 1.4 is read", () => {
	const text = sample("log-1411.witsml.xml").toString();
	const { kind, layers } = described(witsmlFormat, text);
	const [log] = layers;
	assert.deepEqual([kind, log.name, log.rows], ["log", "Drilling log", 4]);
	assert.deepEqual(log.facts, {
		well: "Test Well 1",
		wellbore: "Test Bore 1",
		company: "Example Services",
		created: "2001-02-03T04:05:06.000Z",
		indexType: "measured depth",
		direction: "increasing",
	});
	const { name: _name, ...rate } = log.fields[1];
	assert.deepEqual(rate, {
		type: "number",
		unit: "m/h",
		values: 2,
		missing: 2,
		statistics: { min: 12.5, max: 14.5, mean: 13.5 },
	});
	assert.deepEqual([log.fields[2].type, log.fields[2].unit], ["text", null]);
	refused(witsmlFormat, text.replace('version="1.4.1.1"', 'version="1.3.1.1"'), /another version/);
	refused(witsmlFormat, "<wells/>", /not a WITSML log/);
	refused(witsmlFormat, text.replace("m,m/h,unitless", "m,m/h"), /number of units/);
	refused(witsmlFormat, text.replace("499,12.5,shale", "499,12.5"), /number of values/);
});

test("a unit that the file states can be confirmed, and never replaced", () => {
	const unit = (value: string, origin: SourceUnit["origin"]): SourceUnit[] => [
		{ field: "1/MAIN.DEPT", unit: value, origin },
	];
	assert.equal(described(dlisFormat, sample("log.dlis"), unit("m", "header")).layers[0].fields[0].unit, "m");
	refused(dlisFormat, sample("log.dlis"), /differs from the file/, unit("ft", "header"));
	refused(dlisFormat, sample("log.dlis"), /differs from the file/, unit("ft", "operator-declared"));
	const status: SourceUnit[] = [{ field: "TOOL_STATUS", unit: "count", origin: "operator-declared" }];
	assert.equal(
		described(dlisFormat, sample("log.dlis"), status).layers[0].fields[2].unit,
		"count",
		"a gap may be filled",
	);
});
