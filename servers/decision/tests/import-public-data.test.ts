import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { openPublisher, publisherConfiguration } from "@shaleyeah/connectors/rehearsal";
import { importPublicData } from "../src/import-public-data.js";
import { scope } from "./fixtures/investment.js";

/** One line in the layout of BOEM's lease table, as published on 28 December 2026. The leases are fictional. */
function lease(values: Record<number, string>) {
	const line = Array(300).fill(" ");
	for (const [start, text] of Object.entries(values)) line.splice(Number(start) - 1, text.length, ...text);
	return `${line.join("")}\r\n`;
}
const offered = (number: string, sale: string, block: string, bid: string) =>
	lease({
		1: number,
		17: sale,
		51: "20230701",
		59: " 5",
		74: "18.7500000",
		87: "   5760.000000",
		101: "   5760.000000",
		115: "   10.00",
		123: bid.padStart(13),
		136: bid && "       251.76",
		150: " 2520 3002AWGM",
		171: "PRIMRY",
		289: block.slice(0, 2),
		293: block.slice(2),
	});
const PUBLISHED = [
	offered("G99901", "259", "GC  126", "1450123.00"),
	offered("G99902", "259", "GC  136A", "602500.00"),
	offered("G99903", "BBG9", "GC  137", ""),
	offered("G99904", "259", "MI  519", "90123.00"),
].join("");
const FILE = "leases.dat";
const clock = () => new Date("2026-12-28T12:00:00Z");
const example = () => fs.readFile(new URL("../examples/import-lease-bids.json", import.meta.url), "utf8");

/** The example for operators, with the paths, account and publisher of this test. */
async function agency(t: TestContext) {
	const site = await openPublisher({ [FILE]: PUBLISHED }, { folder: "/Leasing/Files/" });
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
	// The example names a table of the archive. This publisher serves the table itself.
	delete config.selection.table;
	const file = path.join(site.root, "import.json");
	const write = () => fs.writeFile(file, JSON.stringify(config), { mode: 0o600 });
	await write();
	return { ...site, config, file, write };
}

test("the leases of one area and of chosen sales are kept with the winning bids, as published", async (t) => {
	const s = await agency(t);
	const entry = await importPublicData(s.file, { clock });
	const text = await fs.readFile(s.config.outputFile, "utf8");
	const [header, ...rows] = text.trim().split("\n");
	assert.deepEqual(header.split(","), s.config.selection.columns);
	assert.deepEqual(
		rows.map((row) => row.split(",")[0]),
		["G99901", "G99902"],
	);
	assert.equal(rows[1], "G99902,259,20230701,GC,136A,5760.000000,602500.00,251.76,18.7500000,PRIMRY");
	assert.equal(entry.evidence.revision, createHash("sha256").update(text).digest("hex"));
	assert.deepEqual([entry.evidence.id, entry.format], ["evidence.lease-bids", "csv"]);
	assert.deepEqual(
		entry.units.map(({ field, unit }) => [field, unit]),
		[
			["INITIAL_AREA", "acre"],
			["BID_AMOUNT", "USD"],
			["BID_PER_UNIT", "USD/acre"],
		],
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
	["a lease without a bid", (s) => s.config.selection.rows.SALE_NUMBER.push("BBG9"), "value_not_reported"],
	["a file whose lines are cut", (s) => (s.files[FILE] = PUBLISHED.slice(0, 250)), "revision_mismatch"],
	["an area without leases", (s) => (s.config.selection.rows.AREA_CODE = ["ZZ"]), "no_rows"],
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
