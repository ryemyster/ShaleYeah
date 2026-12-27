import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { openPublisher, publisherConfiguration } from "@shaleyeah/connectors/rehearsal";
import { importPublicData } from "../src/import-public-data.js";
import { scope } from "./fixtures/infrastructure.js";

/** The layout of BSEE's table, as published on 26 December 2026. The records are fictional. */
const PUBLISHED = `"SEGMENT_NUM","ORIG_ID_NAME","ORIG_AR_CODE","ORIG_BLK_NUM","DEST_ID_NAME","DEST_AR_CODE","DEST_BLK_NUM","STATUS_CODE","PPL_SIZE_CODE","PROD_CODE","APPROVED_DATE","SEG_LENGTH","MAOP_PRSS"
"99901","A","GC","  782","B","GC","  603","ACT","12","OIL",6/20/2000,"15209","2130"
"99902","A","GC","  782","SSTI","GC","  738","OUT","06-08","GAS",5/1/1998,"250",""
"99903","A","GC","  782","C","GC","  740","PROP","08","GAS",5/1/2026,"","1440"
"99904","A","ST","  213","B","ST","  198","ACT","06","BLKG",6/20/2000,"900","2130"
`;
const FILE = "segments.txt";
const clock = () => new Date("2026-12-28T12:00:00Z");
const example = () => fs.readFile(new URL("../examples/import-pipeline-segments.json", import.meta.url), "utf8");

/** The example for operators, with the paths, account and publisher of this test. */
async function agency(t: TestContext) {
	const site = await openPublisher({ [FILE]: PUBLISHED }, { folder: "/Pipeline/Files/" });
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
	config.selection.rows.STATUS_CODE = ["ACT", "OUT"];
	const file = path.join(site.root, "import.json");
	const write = () => fs.writeFile(file, JSON.stringify(config), { mode: 0o600 });
	await write();
	return { ...site, config, file, write };
}

test("the segments that start in one block are kept as published, with a range of sizes as text", async (t) => {
	const s = await agency(t);
	const entry = await importPublicData(s.file, { clock });
	const text = await fs.readFile(s.config.outputFile, "utf8");
	const [header, ...rows] = text.trim().split("\n");
	assert.deepEqual(header.split(","), s.config.selection.columns);
	assert.deepEqual(
		rows.map((row) => row.split(",")[0]),
		["99901", "99902"],
	);
	assert.equal(entry.evidence.revision, createHash("sha256").update(text).digest("hex"));
	assert.deepEqual([entry.evidence.id, entry.format], ["evidence.pipeline-segments", "csv"]);
	assert.deepEqual(
		entry.units.map(({ field, unit }) => [field, unit]),
		[["SEG_LENGTH", "ft"]],
	);
	assert.equal((await fs.stat(s.config.outputFile)).mode & 0o777, 0o600);
	assert.match(await fs.readFile(s.config.auditFile, "utf8"), /"status":"succeeded"/);
});

for (const [name, change, code] of [
	["a file that changed since it was registered", (s) => (s.files[FILE] += " "), "revision_mismatch"],
	["a file that is gone", (s) => delete s.files[FILE], "source_unavailable"],
	["a revoked grant", (s) => (s.config.connectorConfiguration.grant.revoked = true), "access_denied"],
	["an old file", (s) => (s.config.connectorConfiguration.manifest.limits.maxAgeSeconds = 60), "stale_evidence"],
	["a column that is not there", (s) => s.config.selection.columns.push("PRICE"), "column_missing"],
	["a segment without a length", (s) => s.config.selection.rows.STATUS_CODE.push("PROP"), "value_not_reported"],
	["a block without pipelines", (s) => (s.config.selection.rows.ORIG_BLK_NUM = ["1"]), "no_rows"],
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
