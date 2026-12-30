/** Maps, tables and feeds are described, never interpreted (#852). */
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { type DatasetLayer, SourceAccessError, standardFormats } from "@shaleyeah/connectors";
import { installedFormats } from "../src/configuration.js";
import { connectedServer, principal } from "./fixtures/connected-server.js";
import { reviewFixture } from "./fixtures/review-fixture.js";
import { pluggableSourceConfig } from "./fixtures/source-config.mjs";

const SAMPLES = new URL("sample-files/geology/", import.meta.url);

interface Answer {
	success: boolean;
	sourceError?: { code: string };
	inputError?: { code: string };
	analysis: {
		interpretation: null;
		dataset: Record<string, unknown>;
		layers: { data: DatasetLayer[]; hasMore: boolean; totalCount: number; cursor?: string };
		sourceArtifact: { contractVersion: string; evidence: { id: string } };
	};
}

async function review(t: TestContext, name: string, format: string, units: unknown[] = [], formats = installedFormats) {
	const directory = realpathSync(mkdtempSync(path.join(os.tmpdir(), "geowiz-dataset-")));
	t.after(() => rmSync(directory, { recursive: true, force: true }));
	const file = path.join(directory, name);
	if (name.endsWith(".las")) copyFileSync(new URL("sample-files/sample.las", import.meta.url), file);
	else writeFileSync(file, readFileSync(new URL(name, SAMPLES)), { mode: 0o600 });
	const config = await pluggableSourceConfig(file, principal, format, units);
	const { client, sourceEvents } = await connectedServer(t, config, formats, ["review_dataset", "assess_quality"]);
	const call = async (tool: string, args = {}) => {
		const result = await client.callTool({ name: tool, arguments: { filePath: file, ...args } });
		return { ...result, content: result.structuredContent as unknown as Answer };
	};
	return { call, client, sourceEvents, id: config.sources[0].evidence.id };
}

test("a GeoPackage is described with its layers, units, coverage and source", async (t) => {
	const { call, id } = await review(t, "field.gpkg", "geopackage", [
		{ field: "wells.depth_m", unit: "m", origin: "operator-declared" },
	]);
	const { content } = await call("review_dataset");
	const { analysis } = content;
	assert.equal(content.success, true);
	assert.deepEqual(["status" in analysis, analysis.interpretation], [false, null]);
	assert.deepEqual(analysis.dataset, { format: "geopackage", kind: "map", title: null, layerCount: 3, notRead: [] });
	const wells = analysis.layers.data.find((layer) => layer.name === "wells");
	assert.equal(wells?.positions?.crs, "EPSG:32613");
	assert.equal(wells?.fields.find((field) => field.name === "depth_m")?.unit, "m");
	assert.equal(analysis.sourceArtifact.evidence.id, id);
	assert.equal(analysis.sourceArtifact.contractVersion, "0.2.0");
});

test("one layer or one page can be read, and an unknown layer is an input error", async (t) => {
	const { call } = await review(t, "field.gpkg", "geopackage");
	const one = (await call("review_dataset", { layer: "units" })).content.analysis;
	assert.deepEqual(
		one.layers.data.map((layer) => layer.name),
		["units"],
	);
	const page = (await call("review_dataset", { pageSize: 2 })).content.analysis.layers;
	assert.deepEqual([page.data.length, page.hasMore, page.totalCount], [2, true, 3]);
	const next = (await call("review_dataset", { pageSize: 2, cursor: page.cursor })).content.analysis.layers;
	assert.deepEqual([next.data.length, next.hasMore], [1, false]);
	const missing = await call("review_dataset", { layer: "pay zones" });
	assert.equal(missing.isError, true);
	assert.deepEqual(missing.content.inputError, { code: "unknown_layer" });
	// A model took the title of a map for its layer, was refused without a name, and gave up.
	assert.match(String(missing.content.error), /no layer with that name\. It has: remarks, units, wells/);
});

test("a log is not a dataset, a dataset is not a log, and an uninstalled format is refused at start", async (t) => {
	const map = await review(t, "wells.geojson", "geojson");
	const asLog = await map.call("assess_quality");
	assert.deepEqual([asLog.isError, asLog.content.sourceError], [true, { code: "unsupported_capability" }]);
	// In a rehearsal a model took a readable log to the wrong tool, and then told the user that it cannot be read.
	assert.match(String(asLog.content.error), /not a LAS log.*review_dataset/);
	const log = await review(t, "approved.las", "las", [{ field: "DEPT", unit: "FT", origin: "header" }]);
	const asMap = await log.call("review_dataset");
	assert.deepEqual([asMap.isError, asMap.content.sourceError], [true, { code: "unsupported_capability" }]);
	assert.match(String(asMap.content.error), /is a LAS log.*process_well_logs/);
	await assert.rejects(review(t, "wells.kml", "kml", [], standardFormats), SourceAccessError);
});

test("every adopted format reaches the tool", async (t) => {
	for (const [name, format, kind] of [
		["agency-tables.zip", "delimited", "table"],
		["core.xlsx", "xlsx", "table"],
		["wells.geojson", "geojson", "map"],
		["field-shapefiles.zip", "shapefile", "map"],
		["wells.kmz", "kml", "map"],
		["wells-feed.rss", "feed", "feed"],
		["log.dlis", "dlis", "log"],
		["log-1411.witsml.xml", "witsml", "log"],
		["survey.segy", "segy", "seismic"],
	]) {
		const { content } = await (await review(t, name, format)).call("review_dataset");
		assert.deepEqual([content.success, content.analysis?.dataset.kind], [true, kind], name);
	}
});

test("a finding can rest on a map database, and a changed map blocks the save", async (t) => {
	const directory = realpathSync(mkdtempSync(path.join(os.tmpdir(), "geowiz-map-review-")));
	t.after(() => rmSync(directory, { recursive: true, force: true }));
	const file = path.join(directory, "field.gpkg");
	const bytes = readFileSync(new URL("field.gpkg", SAMPLES));
	writeFileSync(file, bytes, { mode: 0o600 });
	const f = await reviewFixture(undefined, (requester) => pluggableSourceConfig(file, requester, "geopackage", []));
	t.after(async () => f.close());
	const receipt = await f.workflow.prepare(f.candidate, f.requester, null);
	const { packet } = await f.workflow.inspect(receipt.reviewId, f.reviewer);
	const { hash } = f.config.sources[0].evidence;
	assert.equal(packet.sources[0].text, `(binary source, ${bytes.length} bytes, SHA-256 ${hash.value})`);
	const approved = await f.workflow.decide(receipt.reviewId, receipt.packetDigest, "approve", "Checked", f.reviewer);
	const save = { reviewId: receipt.reviewId, packetDigest: receipt.packetDigest, grantId: approved.grantId };
	writeFileSync(file, Buffer.concat([bytes, Buffer.alloc(1)]));
	await assert.rejects(f.workflow.execute(save, f.requester), /verification_unavailable/);
	writeFileSync(file, bytes);
	assert.equal((await f.workflow.execute(save, f.requester)).stored, true);
});

test("a map says which wells have no position, what has no unit, and how old it is", async (t) => {
	// In a rehearsal `unit: null` became feet and metres, and `empty: 1` was told of the wrong well.
	const { content } = await (await review(t, "wells.geojson", "geojson")).call("review_dataset");
	const { analysis } = content as unknown as {
		analysis: { layers: { data: DatasetLayer[] }; sourceDate: { asOf: string; ageInDays: number } };
	};
	const [layer] = analysis.layers.data;
	assert.deepEqual(new Set(layer.fields.map(({ unit }) => unit)), new Set(["not-stated"]));
	const place = "in the file";
	assert.deepEqual(
		layer.sample.map((row) => [row.well_id, row["(position)"]]),
		[
			["00101", place],
			["00102", place],
			["00103", place],
			["00104", "no position in the file"],
		],
	);
	assert.match(analysis.sourceDate.asOf, /^\d{4}-\d{2}-\d{2}$/);
	assert.equal(analysis.sourceDate.ageInDays, 0);
});
