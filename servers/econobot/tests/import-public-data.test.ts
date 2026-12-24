import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { type TestContext, test } from "node:test";
import { createCredentialResolver, fileAdapter } from "@shaleyeah/sdk";
import { importPublicData } from "../src/import-public-data.js";
import { answer, eiaSite, KEY, row } from "./fixtures/eia.js";
import { fixture, ref, who } from "./fixtures/scenario.js";

const credentials = createCredentialResolver({ file: fileAdapter() });
const site = (t: TestContext) =>
	eiaSite(t, [answer([row("2026-07", "79.10"), row("2026-08", "88.4")]), answer([row("2026-09", "97.31")])]);

test("live prices become one private source that a scenario can cite", async (t) => {
	const s = await site(t);
	const entry = await importPublicData(s.file, { clock: s.clock, credentials });
	const text = await fs.readFile(s.config.outputFile, "utf8");
	assert.equal(text.split("\n")[1], "2026-07,RWTC,79.10,USD,bbl,monthly");
	const hash = createHash("sha256").update(text).digest("hex");
	assert.deepEqual([entry.evidence.id, entry.evidence.revision], ["evidence.market-prices", hash]);
	assert.deepEqual(
		[entry.format, entry.units[0].unit, entry.evidence.asOf],
		["csv", "USD/bbl", "2026-10-10T00:00:00Z"],
	);
	assert.equal((await fs.stat(s.config.outputFile)).mode & 0o777, 0o600);
	assert.deepEqual(s.keys, [KEY, KEY], "the key travels in the header");
	const audit = await fs.readFile(s.config.auditFile, "utf8");
	assert.equal(audit.match(/"status":"succeeded"/g)?.length, 2);
	assert.ok(![audit, text, JSON.stringify(entry), ...s.requests].some((part) => part.includes(KEY)));

	// The scenario service reads it as one more input of the task, next to the operator's price deck.
	const f = fixture();
	f.texts.set("market-prices", text);
	f.bind();
	const read = await f.service.readSource(entry.evidence, who).catch(() => undefined);
	assert.equal(read, undefined, "only an exact reference is accepted");
	const { id, revision } = entry.evidence;
	assert.match((await f.service.readSource({ id, revision }, who)).text, /2026-09,RWTC,97.31/);
	const { work } = await f.service.draft(ref, ["base"], "r1", who);
	assert.ok(work.kind === "work-product" && work.evidence.some((evidence) => evidence.id === id));
});

for (const [name, change, code] of [
	[
		"an answer that changed since it was registered",
		(s) => (s.files[Object.keys(s.files)[0]] += " "),
		"revision_mismatch",
	],
	["an answer that is gone", (s) => delete s.files[Object.keys(s.files)[1]], "source_unavailable"],
	["a revoked grant", (s) => (s.config.connectorConfiguration.grant.revoked = true), "access_denied"],
	[
		"an address outside the allowed folder",
		(s) => (s.config.connectorConfiguration.sources[0].locator = "https://localhost:1/v2/other/data/"),
		"access_denied",
	],
	[
		"a source that is too old",
		(s) => (s.config.connectorConfiguration.manifest.limits.maxAgeSeconds = 60),
		"stale_evidence",
	],
	["prices that are too old", (s) => (s.config.selection.maxObservationAgeDays = 5), "stale_prices"],
	["a unit that the source does not declare", (s) => (s.config.selection.reportedUnit = "$/MMBTU"), "unit_mismatch"],
] as [string, (s: Awaited<ReturnType<typeof eiaSite>>) => unknown, string][])
	test(`${name} stops the import, and no prices are written`, async (t) => {
		const s = await site(t);
		change(s);
		await s.write();
		await assert.rejects(importPublicData(s.file, { clock: s.clock, credentials }), { code });
		await assert.rejects(fs.stat(s.config.outputFile));
	});

/** Ready to use with an example: its paths, account and files belong to this test. */
async function fromExample(s: Awaited<ReturnType<typeof eiaSite>>, name: string) {
	const text = await fs.readFile(new URL(`../examples/${name}`, import.meta.url), "utf8");
	const example = JSON.parse(text.replaceAll("/absolute/private", s.root));
	example.localOperator.uid = process.getuid!();
	return example;
}

for (const name of ["import-eia-prices.json", "import-federal-sales.json"])
	test(`${name} is complete once its paths are filled in`, async (t) => {
		const s = await site(t);
		await fs.writeFile(s.file, JSON.stringify(await fromExample(s, name)), { mode: 0o600 });
		// Its grant has ended by then, so the configuration is read in full and nothing is downloaded.
		const later = () => new Date("2028-01-01T00:00:00Z");
		await assert.rejects(importPublicData(s.file, { clock: later, credentials }), { code: "access_denied" });
	});

test("the federal sales example keeps the chosen state, with the units that it declares", async (t) => {
	const s = await site(t);
	const { selection } = await fromExample(s, "import-federal-sales.json");
	const { columns, units } = selection as { columns: string[]; units: Record<string, string> };
	const line = (state: string) => [
		"Royalties",
		...columns.map((name) => ({ "State/Offshore Region": state, Commodity: "Oil" })[name] ?? "0.12"),
	];
	const text = `${[["Revenue Type", ...columns], line("Colorado"), line("Wyoming")].map((row) => row.join(",")).join("\n")}\n`;
	const [file] = Object.keys(s.files);
	const { connectorConfiguration: connector } = s.config;
	const [source] = connector.sources;
	Object.assign(s.config, { selection });
	connector.sources = [source];
	connector.manifest.formats = ["csv"];
	source.format = "csv";
	source.evidence.hash.value = createHash("sha256").update(text).digest("hex");
	s.files[file] = text;
	await s.write();
	await assert.rejects(importPublicData(s.file, { clock: s.clock, credentials }), { code: "unit_mismatch" });
	source.units = Object.entries(units).map(([field, unit]) => ({ field, unit, origin: "operator-declared" }));
	await s.write();
	const entry = await importPublicData(s.file, { clock: s.clock, credentials });
	assert.deepEqual(entry.units, source.units);
	const kept = (await fs.readFile(s.config.outputFile, "utf8")).trimEnd().split("\n");
	assert.deepEqual(kept, [columns.join(","), line("Colorado").slice(1).join(",")]);
});
