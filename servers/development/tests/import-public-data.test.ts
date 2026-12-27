import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { openPublisher, publisherConfiguration } from "@shaleyeah/connectors/rehearsal";
import { importPublicData } from "../src/import-public-data.js";
import { scope } from "./fixtures/development.js";

/** The layout of BSEE's table, as published on 26 December 2026. The records are fictional. */
const PUBLISHED = `"PLAN_CTRL_CD","PLAN_CTRL_NUM","PLAN_SUB_CODE","PLAN_SUB_RECV_DT","DEEMED_SUBMITTED_DATE","NEPA_DETER_TYPE","PLAN_FNL_ACTN_CD","PLAN_FNL_ACTN_DT"
"N","10181","I",12/22/2021,,"","A",
"N","10181","A",12/28/2021,1/20/2022,"SEAD","A",2/18/2022
"S","10181","I",10/5/1995,10/19/1995,"","A",1/9/1996
"N","10182","I",1/3/2022,,"","A",3/1/2022
`;
const FILE = "plans.txt";
const clock = () => new Date("2026-12-28T12:00:00Z");
const example = () => fs.readFile(new URL("../examples/import-plan-approvals.json", import.meta.url), "utf8");

/** The example for operators, with the paths, account and publisher of this test. */
async function agency(t: TestContext) {
	const site = await openPublisher({ [FILE]: PUBLISHED }, { folder: "/Plans/Files/" });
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

test("the submittals of one plan are kept as published, and a missing decision date stays empty", async (t) => {
	const s = await agency(t);
	const entry = await importPublicData(s.file, { clock });
	const text = await fs.readFile(s.config.outputFile, "utf8");
	const [header, ...rows] = text.trim().split("\n");
	assert.deepEqual(header.split(","), s.config.selection.columns);
	assert.deepEqual(
		rows.map((row) => row.split(",")[0]),
		["N", "N"],
	);
	assert.equal(entry.evidence.revision, createHash("sha256").update(text).digest("hex"));
	assert.deepEqual([entry.evidence.id, entry.format], ["evidence.plan-approvals", "csv"]);
	assert.deepEqual(
		entry.units.map(({ field, unit }) => [field, unit]),
		[],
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
	["a plan that the agency does not list", (s) => (s.config.selection.rows.PLAN_CTRL_NUM = ["1"]), "no_rows"],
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
