import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { openPublisher, publisherConfiguration } from "@shaleyeah/connectors/rehearsal";
import { importPublicData } from "../src/import-public-data.js";
import { titleRefSchema } from "../src/title-packet.js";
import { scope } from "./fixtures/title.js";

/** The layout of BOEM's lease owner table, as published on 24 December 2026. The companies are fictional. The first
 * owner stands there twice, as some real ones do. */
const cobalt = `"G13964","02417","Cobalt Example, LLC","C","1","290141",10/12/2017,11/15/2010,,"","62.5",9/1/2016,"G13964"`;
const OWNERS = `"LEASE_NUMBER","MMS_COMPANY_NUM","BUS_ASC_NAME","ASGN_STATUS_CODE","OWNER_ALIQUOT_CD","SN_LSE_OWNER","ASSGN_APRV_DATE","MMS_STRT_DATE","ASSGN_TERM_DATE","OWNER_GROUP_CODE","ASSIGNMENT_PCT","ASSGN_EFF_DATE","LEASE_NUM"
${cobalt}
${cobalt}
"G13964","02513","Cedar Example, LLC","C","1","290142",10/12/2017,5/4/2001,,"","37.5",9/1/2016,"G13964"
"G10741","02417","Cobalt Example, LLC","C","1","289705",8/11/2017,11/15/2010,,"","98",9/1/2016,"G10741"
`;
const FILE = "owners.txt";
const clock = () => new Date("2026-12-26T12:00:00Z");
const example = () => fs.readFile(new URL("../examples/import-lease-owners.json", import.meta.url), "utf8");

/** The example for operators, with the paths, account and publisher of this test. */
async function ownerSite(t: TestContext) {
	const site = await openPublisher({ [FILE]: OWNERS }, { folder: "/Leasing/Files/" });
	t.after(site.close);
	const config = JSON.parse(
		(await example()).replaceAll("/absolute/private/exports", site.root).replaceAll("/absolute/private", site.root),
	);
	const [unit] = config.connectorConfiguration.sources[0].units;
	config.localOperator.uid = process.getuid!();
	config.connectorConfiguration = publisherConfiguration(site, {
		scope,
		format: "delimited",
		unit,
		expiresAt: "2026-12-27T00:00:00Z",
		asOf: ["2026-12-24T00:00:00Z"],
	});
	const file = path.join(site.root, "import.json");
	const write = () => fs.writeFile(file, JSON.stringify(config), { mode: 0o600 });
	await write();
	return { ...site, config, file, write };
}

test("the owners of one lease are kept as published, and a repeated row counts once", async (t) => {
	const s = await ownerSite(t);
	const entry = await importPublicData(s.file, { clock });
	const text = await fs.readFile(s.config.outputFile, "utf8");
	const [, ...owners] = text.trim().split("\n");
	assert.deepEqual(
		owners.map((row) => row.split('"')[1]),
		["Cobalt Example, LLC", "Cedar Example, LLC"],
	);
	assert.equal(entry.evidence.revision, createHash("sha256").update(text).digest("hex"));
	assert.deepEqual([entry.evidence.id, entry.format], ["evidence.lease-owners", "csv"]);
	assert.deepEqual(entry.units, [{ field: "ASSIGNMENT_PCT", unit: "percent", origin: "operator-declared" }]);
	assert.equal((await fs.stat(s.config.outputFile)).mode & 0o777, 0o600);
	assert.match(await fs.readFile(s.config.auditFile, "utf8"), /"status":"succeeded"/);
	assert.doesNotThrow(() => titleRefSchema.parse({ id: entry.evidence.id, revision: entry.evidence.revision }));
});

for (const [name, change, code] of [
	["a file that changed since it was registered", (s) => (s.files[FILE] += " "), "revision_mismatch"],
	["a file that is gone", (s) => delete s.files[FILE], "source_unavailable"],
	["a revoked grant", (s) => (s.config.connectorConfiguration.grant.revoked = true), "access_denied"],
	["an old file", (s) => (s.config.connectorConfiguration.manifest.limits.maxAgeSeconds = 60), "stale_evidence"],
	["a lease that the agency does not list", (s) => (s.config.selection.rows.LEASE_NUMBER = ["G00001"]), "no_rows"],
	["a column that is not there", (s) => s.config.selection.columns.push("NRI"), "column_missing"],
] as [string, (s: Awaited<ReturnType<typeof ownerSite>>) => unknown, string][])
	test(`${name} stops the import, and nothing is written`, async (t) => {
		const s = await ownerSite(t);
		change(s);
		await s.write();
		await assert.rejects(importPublicData(s.file, { clock }), { code });
		await assert.rejects(fs.stat(s.config.outputFile));
	});

test("the example is complete once its paths are filled in", async (t) => {
	const s = await ownerSite(t);
	const config = JSON.parse((await example()).replaceAll("/absolute/private", s.root));
	config.localOperator.uid = process.getuid!();
	await fs.writeFile(s.file, JSON.stringify(config), { mode: 0o600 });
	// Its grant has ended by then, so the configuration is read in full and nothing is downloaded.
	const later = () => new Date("2028-01-01T00:00:00Z");
	await assert.rejects(importPublicData(s.file, { clock: later }), { code: "access_denied" });
});
