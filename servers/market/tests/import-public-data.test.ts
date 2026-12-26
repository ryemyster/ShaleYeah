import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { type TestContext, test } from "node:test";
import { createCredentialResolver, fileAdapter } from "@shaleyeah/sdk";
import { importPublicData } from "../src/import-public-data.js";
import { answer, eiaSite, KEY } from "./fixtures/eia.js";
import { employeeFixture, who } from "./fixtures/employee.js";

const credentials = createCredentialResolver({ file: fileAdapter() });
type Site = Awaited<ReturnType<typeof eiaSite>>;
const run = (s: Site, clock = s.clock) => importPublicData(s.file, { clock, credentials });

test("live answers become one private file of series, which a task cites next to the operator's own price", async (t: TestContext) => {
	const s = await eiaSite(t);
	const entry = await run(s);
	const text = await fs.readFile(s.config.outputFile, "utf8");
	const { series } = JSON.parse(text);
	assert.deepEqual(series[0], {
		id: "eia.wti",
		commodity: "oil",
		location: "Cushing",
		basis: "spot-benchmark",
		unit: "USD/bbl",
		frequency: "monthly",
		retrievedAt: "2026-11-13T06:00:00.000Z",
		vintage: null,
		sourceUri: `${s.origin}petroleum/pri/spt/data/`,
		heatContent: null,
		observations: [
			{ period: "2026-08", value: 83.9 },
			{ period: "2026-09", value: 97.31 },
		],
	});
	assert.deepEqual([series[2].unit, series[2].observations], ["BTU/CF", [{ period: "2026-09", value: 1087 }]]);
	const hash = createHash("sha256").update(text).digest("hex");
	assert.deepEqual([entry.evidence.id, entry.evidence.revision, entry.format], ["evidence.published", hash, "json"]);
	assert.equal((await fs.stat(s.config.outputFile)).mode & 0o777, 0o600);
	assert.deepEqual(s.keys, [KEY, KEY, KEY], "the key travels in the header");
	const audit = await fs.readFile(s.config.auditFile, "utf8");
	assert.equal(audit.match(/"status":"succeeded"/g)?.length, 3);
	assert.ok(![audit, text, JSON.stringify(entry), ...s.requests].some((part) => part.includes(KEY)));

	const f = employeeFixture();
	f.texts.set("published", text);
	f.bind();
	const { series: known } = await f.service.inspect(f.ref(), who);
	assert.deepEqual(
		known.slice(-3).map(({ id, basis }) => [id, basis]),
		[
			["eia.wti", "spot-benchmark"],
			["eia.colorado", "regional-average"],
			["eia.heat", "heat-content"],
		],
	);
});

/** The publisher sends something else, and the operator has registered it. */
function publish(s: Site, index: number, text: string) {
	s.files[Object.keys(s.files)[index] as keyof typeof s.files] = text;
	s.config.connectorConfiguration.sources[index].evidence.hash.value = createHash("sha256").update(text).digest("hex");
}
for (const [name, change, code] of [
	[
		"an answer that changed",
		(s) => (s.files[Object.keys(s.files)[0] as keyof typeof s.files] += " "),
		"revision_mismatch",
	],
	[
		"an answer that is gone",
		(s) => delete (s.files as Record<string, string>)[Object.keys(s.files)[1]],
		"source_unavailable",
	],
	["a revoked grant", (s) => (s.config.connectorConfiguration.grant.revoked = true), "access_denied"],
	[
		"a source that is too old",
		(s) => (s.config.connectorConfiguration.manifest.limits.maxAgeSeconds = 60),
		"stale_evidence",
	],
	["prices that are too old", (s) => (s.config.answers[0].maxObservationAgeDays = 5), "stale_prices"],
	[
		"a price that EIA withheld",
		(s) => publish(s, 1, answer("F004008__3", "$/BBL", { "2026-09": null })),
		"price_not_reported",
	],
	[
		"a unit that the source does not declare",
		(s) => (s.config.answers[0].series[0].reportedUnit = "$/MMBTU"),
		"unit_mismatch",
	],
	["a series from another answer", (s) => (s.config.answers[0].series[0].eiaSeries = "RBRTE"), "unknown_series"],
	["a source that nothing is kept from", (s) => s.config.answers.pop(), "configuration"],
	["the same source twice", (s) => (s.config.answers[1].source = "source.1"), "configuration"],
	["two series with one name", (s) => (s.config.answers[1].series[0].id = "eia.wti"), "configuration"],
	[
		"heat content that is called a price",
		(s) => (s.config.answers[2].series[0].basis = "spot-benchmark"),
		"configuration",
	],
	[
		"a price that is called heat content",
		(s) => (s.config.answers[0].series[0].basis = "heat-content"),
		"configuration",
	],
] as [string, (s: Site) => unknown, string][])
	test(`${name} stops the import, and nothing is written`, async (t: TestContext) => {
		const s = await eiaSite(t);
		change(s);
		await s.write();
		await assert.rejects(run(s), { code });
		await assert.rejects(fs.stat(s.config.outputFile));
	});

test("a published price cannot be imported as the operator's own", async (t: TestContext) => {
	const s = await eiaSite(t);
	s.config.answers[0].series[0].basis = "realized";
	await s.write();
	await assert.rejects(run(s), /basis/);
	assert.deepEqual(s.requests, []);
});

test("the example is complete once its paths are filled in", async (t: TestContext) => {
	const s = await eiaSite(t);
	const text = await fs.readFile(new URL("../examples/import-eia-series.json", import.meta.url), "utf8");
	const example = JSON.parse(text.replaceAll("/absolute/private", s.root));
	example.localOperator.uid = process.getuid!();
	await fs.writeFile(s.file, JSON.stringify(example), { mode: 0o600 });
	// Its grant has ended by then, so the configuration is read in full and nothing is downloaded.
	await assert.rejects(
		run(s, () => new Date("2028-01-01T00:00:00Z")),
		{ code: "access_denied" },
	);
});
