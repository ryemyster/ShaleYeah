import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { openPublisher, publisherConfiguration } from "@shaleyeah/connectors/rehearsal";
import type { BoundSource } from "@shaleyeah/sdk";
import { importPublicData } from "../src/import-public-data.js";
import { decodeQAData } from "../src/qa-data.js";
import { qaProfileSchema } from "../src/qa-rules.js";
import { scope } from "./fixtures/qa.js";

/** The layout of BSEE's table, as published on 26 December 2026. The records are fictional. */
const PUBLISHED = `"API_WELL_NUMBER","WELL_NAME","WELL_NAME_SUFFIX","COMPANY_NAME","WELL_SPUD_DATE","TOTAL_DEPTH_DATE","BH_TOTAL_MD","WELL_BORE_TVD","BOREHOLE_STAT_CD","BOTM_AREA_CODE","BOTM_BLOCK_NUMBER"
"999990000100","A001","ST00BP00","Cobalt Example, LLC",1/30/2024,4/16/2024,"16224","15389","PA","GC","  826"
"999990000200","A002","ST00BP00","Cobalt Example, LLC",5/14/2024,6/8/2024,"22645","21880","COM","GC","  826"
"999990000300","A003","ST00BP00","Cobalt Example, LLC",7/1/2024,,"*****","*****","DRL","GC","  826"
"999990000400","B001","ST00BP00","Cedar Example, LLC",1/2/2024,2/3/2024,"9000","9000","PA","ST","  213"
`;
const FILE = "boreholes.txt";
const clock = () => new Date("2026-12-28T12:00:00Z");
const example = () => fs.readFile(new URL("../examples/import-public-wells.json", import.meta.url), "utf8");

/** The example for operators, with the paths, account and publisher of this test. */
async function agency(t: TestContext) {
	const site = await openPublisher({ [FILE]: PUBLISHED }, { folder: "/Well/Files/" });
	t.after(site.close);
	const config = JSON.parse(
		(await example()).replaceAll("/absolute/private/exports", site.root).replaceAll("/absolute/private", site.root),
	);
	const { units } = config.connectorConfiguration.sources[0];
	config.localOperator.uid = process.getuid!();
	config.connectorConfiguration = publisherConfiguration(site, {
		scope,
		format: "delimited",
		unit: units[0],
		expiresAt: "2026-12-29T00:00:00Z",
		asOf: ["2026-12-26T00:00:00Z"],
	});
	config.connectorConfiguration.sources[0].units = units;
	const file = path.join(site.root, "import.json");
	const write = () => fs.writeFile(file, JSON.stringify(config), { mode: 0o600 });
	await write();
	return { ...site, config, file, write };
}

test("the wells of one block are kept as published, without the ones that are still being drilled", async (t) => {
	const s = await agency(t);
	const entry = await importPublicData(s.file, { clock });
	const text = await fs.readFile(s.config.outputFile, "utf8");
	const [header, ...rows] = text.trim().split("\n");
	assert.deepEqual(header.split(","), s.config.selection.columns);
	assert.deepEqual(
		rows.map((row) => row.split(",")[0]),
		["999990000100", "999990000200"],
	);
	assert.equal(entry.evidence.revision, createHash("sha256").update(text).digest("hex"));
	assert.deepEqual([entry.evidence.id, entry.format], ["evidence.public-wells", "csv"]);
	assert.deepEqual(
		entry.units.map(({ field, unit }) => [field, unit]),
		[
			["BH_TOTAL_MD", "ft"],
			["WELL_BORE_TVD", "ft"],
		],
	);
	assert.equal((await fs.stat(s.config.outputFile)).mode & 0o777, 0o600);
	assert.match(await fs.readFile(s.config.auditFile, "utf8"), /"status":"succeeded"/);

	const rules = await fs.readFile(new URL("../examples/rules.json", import.meta.url), "utf8");
	const [, described] = qaProfileSchema.parse(JSON.parse(rules)).sources;
	const table = { source: { format: "csv", units: entry.units }, text } as unknown as BoundSource;
	const [first] = decodeQAData(table, scope, described).rows;
	assert.equal(first.wellId, "999990000100");
	assert.deepEqual(first.fields.measuredDepth, { value: 16224, unit: "ft", basis: "measured" });
});

for (const [name, change, code] of [
	["a file that changed since it was registered", (s) => (s.files[FILE] += " "), "revision_mismatch"],
	["a file that is gone", (s) => delete s.files[FILE], "source_unavailable"],
	["a revoked grant", (s) => (s.config.connectorConfiguration.grant.revoked = true), "access_denied"],
	["an old file", (s) => (s.config.connectorConfiguration.manifest.limits.maxAgeSeconds = 60), "stale_evidence"],
	["a column that is not there", (s) => s.config.selection.columns.push("PRICE"), "column_missing"],
	["a block without wells", (s) => (s.config.selection.rows.BOTM_BLOCK_NUMBER = ["1"]), "no_rows"],
] as [string, (s: Awaited<ReturnType<typeof agency>>) => unknown, string][])
	test(`${name} stops the import, and nothing is written`, async (t) => {
		const s = await agency(t);
		change(s);
		await s.write();
		await assert.rejects(importPublicData(s.file, { clock }), { code });
		await assert.rejects(fs.stat(s.config.outputFile));
	});

test("the example is complete once its paths are filled in", async (t) => {
	const s = await agency(t);
	const config = JSON.parse((await example()).replaceAll("/absolute/private", s.root));
	config.localOperator.uid = process.getuid!();
	await fs.writeFile(s.file, JSON.stringify(config), { mode: 0o600 });
	// Its grant has ended by then, so the configuration is read in full and nothing is downloaded.
	const later = () => new Date("2028-01-01T00:00:00Z");
	await assert.rejects(importPublicData(s.file, { clock: later }), { code: "access_denied" });
});

test("a well whose depth the agency holds back stays in the table, as published", async (t) => {
	const s = await agency(t);
	s.config.selection.rows.BOREHOLE_STAT_CD.push("DRL");
	await s.write();
	await importPublicData(s.file, { clock });
	const text = await fs.readFile(s.config.outputFile, "utf8");
	assert.match(text, /^999990000300,.*,\*{5},\*{5},DRL$/m);
});
