import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { openPublisher, publisherConfiguration } from "@shaleyeah/connectors/rehearsal";
import { importPublicData } from "../src/import-public-data.js";
import { riskRefSchema } from "../src/joint-scenarios.js";
import { EVENTS, ref, riskFixture, scope, who } from "./fixtures/risk.js";

const QUERY = "query?format=csv&latitude=40.4&longitude=-104.6&maxradiuskm=100";
const clock = () => new Date("2026-10-19T12:00:00Z");

/** The example for operators, with the paths, account and publisher of this test. */
async function earthquakeSite(t: TestContext, events = EVENTS) {
	const site = await openPublisher({ [QUERY]: events }, { folder: "/fdsnws/event/1/" });
	t.after(site.close);
	const example = await fs.readFile(new URL("../examples/import-earthquakes.json", import.meta.url), "utf8");
	const config = JSON.parse(
		example.replaceAll("/absolute/private/exports", site.root).replaceAll("/absolute/private", site.root),
	);
	const { units } = config.connectorConfiguration.sources[0];
	config.localOperator.uid = process.getuid!();
	config.connectorConfiguration = publisherConfiguration(site, {
		scope,
		format: "csv",
		unit: units[0],
		expiresAt: "2026-10-20T00:00:00Z",
		asOf: ["2026-10-10T00:00:00Z"],
	});
	config.connectorConfiguration.sources[0].units = units;
	const file = path.join(site.root, "import.json");
	const write = () => fs.writeFile(file, JSON.stringify(config), { mode: 0o600 });
	await write();
	return { ...site, config, file, write };
}

test("published earthquakes become evidence that a risk of the register names", async (t) => {
	const s = await earthquakeSite(t);
	const entry = await importPublicData(s.file, { clock });
	const text = await fs.readFile(s.config.outputFile, "utf8");
	assert.equal(entry.evidence.revision, createHash("sha256").update(text).digest("hex"));
	assert.deepEqual([entry.evidence.id, entry.format], ["evidence.seismicity", "csv"]);
	assert.equal((await fs.stat(s.config.outputFile)).mode & 0o777, 0o600);
	assert.match(await fs.readFile(s.config.auditFile, "utf8"), /"status":"succeeded"/);
	assert.doesNotThrow(() => riskRefSchema.parse({ id: entry.evidence.id, revision: entry.evidence.revision }));
	assert.match(text, /^time,latitude,longitude,depth,mag,.*\n2021-07-05T08:07:46.167Z,40.4401,-104.655,5.87,2.3,/);
});

for (const [name, change, code] of [
	[
		"an answer that changed since it was registered",
		(s) => (s.files[Object.keys(s.files)[0]] += " "),
		"revision_mismatch",
	],
	["an answer that is gone", (s) => delete s.files[Object.keys(s.files)[0]], "source_unavailable"],
	["a revoked grant", (s) => (s.config.connectorConfiguration.grant.revoked = true), "access_denied"],
	[
		"an address outside the allowed folder",
		(s) => (s.config.connectorConfiguration.sources[0].locator = "https://localhost:1/other/"),
		"access_denied",
	],
	["an old answer", (s) => (s.config.connectorConfiguration.manifest.limits.maxAgeSeconds = 60), "stale_evidence"],
	["another unit", (s) => (s.config.selection.units.depth = "mi"), "unit_mismatch"],
	["no event that was reviewed", (s) => (s.config.selection.rows.status = ["automatic"]), "no_rows"],
] as [string, (s: Awaited<ReturnType<typeof earthquakeSite>>) => unknown, string][])
	test(`${name} stops the import, and nothing is written`, async (t) => {
		const s = await earthquakeSite(t);
		change(s);
		await s.write();
		await assert.rejects(importPublicData(s.file, { clock }), { code });
		await assert.rejects(fs.stat(s.config.outputFile));
	});

test("the example is complete once its paths are filled in", async (t) => {
	const s = await earthquakeSite(t);
	const example = await fs.readFile(new URL("../examples/import-earthquakes.json", import.meta.url), "utf8");
	const config = JSON.parse(example.replaceAll("/absolute/private", s.root));
	config.localOperator.uid = process.getuid!();
	await fs.writeFile(s.file, JSON.stringify(config), { mode: 0o600 });
	// Its grant has ended by then, so the configuration is read in full and nothing is downloaded.
	const later = () => new Date("2028-01-01T00:00:00Z");
	await assert.rejects(importPublicData(s.file, { clock: later }), { code: "access_denied" });
});

test("past events are counted for the employee, and never become a number of the appraisal", async () => {
	const f = riskFixture();
	const model = "joint.fixture";
	const before = await f.service.draft(ref, model, "r1", who);
	f.observe();
	const inputs = await f.service.inspect(ref, who);
	const [events] = inputs.observedEvidence;
	assert.deepEqual([events.sourceRef.id, events.format], ["evidence.seismicity", "csv"]);
	assert.ok("rowCount" in events && events.rowCount === 2);
	assert.deepEqual(events.amounts, [
		{ field: "mag", unit: "magnitude", lowest: 2.3, highest: 2.7, notReported: 0 },
		{ field: "depth", unit: "km", lowest: 5.87, highest: 8.937, notReported: 0 },
	]);
	const [seismicity, other] = inputs.register.entries;
	assert.deepEqual([seismicity.suppliedEvidence, seismicity.evidenceSeenByOperatorOnly], [[events.sourceRef], []]);
	assert.deepEqual([other.suppliedEvidence, other.evidenceSeenByOperatorOnly], [[], ["specialist.1, version r1"]]);
	const unknown = f.service.readSource({ id: "specialist.1", revision: "r1" }, who);
	await assert.rejects(unknown, { code: "source_not_supplied" });
	const after = await f.service.draft(ref, model, "r1", who);
	assert.deepEqual(after.risk, before.risk);
	assert.equal(after.work.evidence.length, 4);
	assert.ok(!after.work.findings[0].evidenceIds.includes("evidence.seismicity"));
	assert.match((await f.service.readSource(events.sourceRef, who)).text, /Greeley/);
});

test("a risk that names another revision of the events than the supplied one is refused", async () => {
	const f = riskFixture();
	f.observe("an-older-revision");
	await assert.rejects(f.service.inspect(ref, who), { code: "evidence_revision_mismatch" });
});
