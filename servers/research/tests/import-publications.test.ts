import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { openPublisher, publisherConfiguration } from "@shaleyeah/connectors/rehearsal";
import { importPublications } from "../src/import-publications.js";
import { researchCorpusSchema } from "../src/research-packet.js";
import { scope } from "./fixtures/research.js";

/** The answers of the Federal Register's service, as published on 28 December 2026. The documents are fictional. */
const RULE = {
	document_number: "2026-99998",
	publication_date: "2026-10-19",
	html_url: "https://www.federalregister.gov/documents/2026/10/19/2026-99998/synthetic-rule",
	agency_names: ["Interior Department", "Ocean Energy Management Bureau"],
	title: "Synthetic Leasing; Corrections",
	abstract: "This document corrects a synthetic citation.",
	action: "Correcting amendments.",
	dates: "Effective on October 19, 2026.",
};
const NOTICE = {
	...RULE,
	document_number: "2026-99999",
	title: "Synthetic Notice of Sale",
	abstract: null,
	dates: null,
};
const clock = () => new Date("2026-12-28T12:00:00Z");
const example = () => fs.readFile(new URL("../examples/import-publications.json", import.meta.url), "utf8");

/** The example for operators, with the paths, account and publisher of this test. */
async function register(t: TestContext) {
	const files = { "2026-99998.json": JSON.stringify(RULE), "2026-99999.json": JSON.stringify(NOTICE) };
	const site = await openPublisher(files);
	t.after(site.close);
	const config = JSON.parse(
		(await example()).replaceAll("/absolute/private/exports", site.root).replaceAll("/absolute/private", site.root),
	);
	config.localOperator.uid = process.getuid!();
	const connector = publisherConfiguration(site, {
		scope,
		format: "json",
		unit: { field: "none", unit: "none" },
		expiresAt: "2026-12-29T00:00:00Z",
		asOf: ["2026-12-26T00:00:00Z", "2026-12-26T00:00:00Z"],
	});
	for (const source of connector.sources) source.units = [];
	config.connectorConfiguration = connector;
	const file = path.join(site.root, "import.json");
	const write = () => fs.writeFile(file, JSON.stringify(config), { mode: 0o600 });
	await write();
	return { ...site, config, file, write };
}

test("each publication becomes a document: its exact words, its agencies and its day, and no empty part", async (t) => {
	const s = await register(t);
	const entry = await importPublications(s.file, { clock });
	const text = await fs.readFile(s.config.outputFile, "utf8");
	assert.equal(entry.evidence.revision, createHash("sha256").update(text).digest("hex"));
	assert.deepEqual([entry.evidence.id, entry.format, entry.units], ["evidence.publications", "json", []]);
	const [rule, notice] = researchCorpusSchema.parse(JSON.parse(text)).documents;
	assert.deepEqual([rule.id, rule.revision], ["federal-register.2026-99998", "2026-10-19"]);
	assert.equal(rule.publisher, "Interior Department; Ocean Energy Management Bureau");
	assert.deepEqual(
		[rule.sourceClass, rule.publishedAt, rule.dataAsOf, rule.retrievedAt],
		["public-reference", "2026-10-19T00:00:00Z", null, clock().toISOString()],
	);
	assert.deepEqual(rule.sections, [
		{ id: "title", text: RULE.title },
		{ id: "abstract", text: RULE.abstract },
		{ id: "action", text: RULE.action },
		{ id: "dates", text: RULE.dates },
	]);
	assert.deepEqual(
		notice.sections.map(({ id }) => id),
		["title", "action"],
	);
	assert.equal((await fs.stat(s.config.outputFile)).mode & 0o777, 0o600);
	assert.match(await fs.readFile(s.config.auditFile, "utf8"), /"status":"succeeded"/);
});

test("a list of agencies that is too long for a name is replaced by the publisher, and never cut", async (t) => {
	const s = await register(t);
	const agency_names = Array.from({ length: 9 }, (_, index) => `Synthetic Department Number ${index}`);
	const changed = JSON.stringify({ ...RULE, agency_names });
	s.files["2026-99998.json"] = changed;
	const hash = createHash("sha256").update(changed).digest("hex");
	const [{ evidence }] = s.config.connectorConfiguration.sources;
	Object.assign(evidence, { revision: hash, hash: { algorithm: "sha256", value: hash } });
	await s.write();
	await importPublications(s.file, { clock });
	const [document] = JSON.parse(await fs.readFile(s.config.outputFile, "utf8")).documents;
	assert.equal(document.publisher, "Federal Register");
});

type Site = Awaited<ReturnType<typeof register>>;
/** The service answers something else, and the operator registered exactly that. */
function answers(s: Site, name: string, body: object) {
	const text = JSON.stringify(body);
	s.files[name] = text;
	const hash = createHash("sha256").update(text).digest("hex");
	const { evidence } = s.config.connectorConfiguration.sources.find(({ locator }: { locator: string }) =>
		locator.endsWith(name),
	);
	Object.assign(evidence, { revision: hash, hash: { algorithm: "sha256", value: hash } });
}
for (const [name, change, code] of [
	["an answer that changed since it was registered", (s) => (s.files["2026-99998.json"] += " "), "revision_mismatch"],
	["a document that is gone", (s) => delete s.files["2026-99998.json"], "source_unavailable"],
	["a revoked grant", (s) => (s.config.connectorConfiguration.grant.revoked = true), "access_denied"],
	["an answer without a date", (s) => answers(s, "2026-99999.json", { title: "No date" }), "invalid_publication"],
	["the same document twice", (s) => answers(s, "2026-99999.json", RULE), "duplicate_publication"],
] as [string, (s: Site) => unknown, string][])
	test(`${name} stops the import, and nothing is written`, async (t) => {
		const s = await register(t);
		change(s);
		await s.write();
		await assert.rejects(importPublications(s.file, { clock }), { code });
		await assert.rejects(fs.stat(s.config.outputFile));
	});

test("the example is complete once its paths are filled in", async (t) => {
	const s = await register(t);
	const config = JSON.parse((await example()).replaceAll("/absolute/private", s.root));
	config.localOperator.uid = process.getuid!();
	await fs.writeFile(s.file, JSON.stringify(config), { mode: 0o600 });
	// Its grant has ended by then, so the configuration is read in full and nothing is downloaded.
	const later = () => new Date("2028-01-01T00:00:00Z");
	await assert.rejects(importPublications(s.file, { clock: later }), { code: "access_denied" });
});
