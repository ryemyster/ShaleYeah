import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { openPublisher, publisherConfiguration } from "@shaleyeah/connectors/rehearsal";
import { effectiveDates, importRegulations } from "../src/import-regulations.js";
import { legalCorpusSchema, legalProvisionApplicability } from "../src/legal-memo.js";
import { scope } from "./fixtures/legal.js";

/** The layout of govinfo.gov and of the eCFR versions service, as published on 24 December 2026. The rule is synthetic. */
const TEXT = `<?xml version="1.0"?>
<CFRGRANULE><FDSYS><CFRTITLE>43</CFRTITLE><DATE>2025-10-01</DATE></FDSYS><SECTION><SECTNO>§ 9999.1-1</SECTNO>
<SUBJECT>Synthetic rule.</SUBJECT><P>(a) A synthetic operator shall keep a <E T="03">synthetic</E> record.</P>
<CITA>[81 FR 1, Nov. 17, 2016]</CITA></SECTION></CFRGRANULE>`;
const version = (date: string, change: object = {}) => ({
	date,
	amendment_date: date,
	identifier: "9999.1-1",
	title: "43",
	type: "section",
	removed: false,
	...change,
});
const answer = (...versions: object[]) => ({ content_versions: versions, meta: { title: "43" } });
const [textFile, versionsFile] = ["CFR-2025-title43-vol2-sec9999-1-1.xml", "title-43.json?part=9999&section=9999.1-1"];
const clock = () => new Date("2026-12-26T12:00:00Z");
const example = () => fs.readFile(new URL("../examples/import-regulations.json", import.meta.url), "utf8");

/** The example for operators, with the paths, account and publisher of this test. */
async function lawSite(t: TestContext) {
	const versions = answer(version("2016-12-19"), version("2017-01-18"), version("2026-03-01"));
	const site = await openPublisher({ [textFile]: TEXT, [versionsFile]: JSON.stringify(versions) });
	t.after(site.close);
	const config = JSON.parse(
		(await example()).replaceAll("/absolute/private/exports", site.root).replaceAll("/absolute/private", site.root),
	);
	const wanted = config.connectorConfiguration.sources;
	config.localOperator.uid = process.getuid!();
	const connector = publisherConfiguration(site, {
		scope,
		format: "cfr",
		unit: { field: "none", unit: "none" },
		expiresAt: "2026-12-27T00:00:00Z",
		asOf: ["2026-12-24T00:00:00Z", "2026-12-24T00:00:00Z"],
	});
	connector.manifest.formats = ["cfr", "json"];
	connector.sources.forEach((source, index) => {
		Object.assign(source, { units: [], format: wanted[index].format });
		source.evidence.id = wanted[index].evidence.id;
	});
	connector.grant.sourceIds = connector.sources.map(({ evidence }) => evidence.id);
	config.connectorConfiguration = connector;
	const file = path.join(site.root, "import.json");
	const write = () => fs.writeFile(file, JSON.stringify(config), { mode: 0o600 });
	await write();
	return { ...site, config, file, write };
}

test("a regulation becomes a document of the corpus: its exact words, its edition and its dates", async (t) => {
	const s = await lawSite(t);
	const entry = await importRegulations(s.file, { clock });
	const text = await fs.readFile(s.config.outputFile, "utf8");
	assert.equal(entry.evidence.revision, createHash("sha256").update(text).digest("hex"));
	assert.deepEqual([entry.evidence.id, entry.format, entry.units], ["evidence.regulations", "json", []]);
	const [document] = legalCorpusSchema.parse(JSON.parse(text)).documents;
	assert.deepEqual(document.documentRef, { id: "cfr.43.9999.1-1", revision: "2025-10-01" });
	assert.equal(document.title, "43 CFR 9999.1-1: Synthetic rule.");
	assert.equal(document.sourceKind, "primary-law");
	const [law, notes] = document.sections;
	assert.equal(law.text, "(a) A synthetic operator shall keep a synthetic record.");
	assert.deepEqual([law.effectiveFrom, law.effectiveUntilExclusive], ["2017-01-18", "2026-03-01"]);
	assert.deepEqual([notes.sectionId, notes.text], ["publisher-notes", "[81 FR 1, Nov. 17, 2016]"]);
});

test("a section supports a requirement only after somebody checked it, and the publisher's notes never do", async (t) => {
	const s = await lawSite(t);
	s.config.regulations[0].sourceStatus = "operator-reviewed";
	await s.write();
	await importRegulations(s.file, { clock });
	const corpus = legalCorpusSchema.parse(JSON.parse(await fs.readFile(s.config.outputFile, "utf8")));
	const matter = {
		version: "0.1.0" as const,
		matterRef: { id: "matter", revision: "r1" },
		jurisdictionId: "your-jurisdiction",
		territoryId: "your-territory",
		activityId: "your-activity",
		questions: [{ questionRef: { id: "question", revision: "r1" }, prompt: "Which record is required?" }],
	};
	const on = (asOfDate: string) =>
		legalProvisionApplicability({ ...matter, asOfDate }, corpus).map((row) => row.reasons);
	assert.deepEqual(on("2025-12-01"), [[], ["unverified-source"]]);
	assert.deepEqual(on("2026-03-01"), [["expired"], ["expired", "unverified-source"]]);
	assert.deepEqual(on("2016-12-31")[0], ["not-yet-effective"]);
});

test("dates come only from the versions of that section, and an unknown start stays unknown", () => {
	const law = { title: "43", section: "9999.1-1", subject: "", edition: "2025-10-01", text: "", notes: "" };
	const other = version("2020-01-01", { identifier: "9999.1-2" });
	assert.deepEqual(effectiveDates(answer(version("2017-01-18"), other), law), {
		effectiveFrom: "2017-01-18",
		effectiveUntilExclusive: null,
	});
	assert.deepEqual(effectiveDates(answer(version("2026-01-05", { removed: true })), law), {
		effectiveFrom: null,
		effectiveUntilExclusive: "2026-01-05",
	});
	for (const versions of [answer(), answer(other), answer(version("2017-01-18", { removed: true }))])
		assert.throws(() => effectiveDates(versions, law), { code: "versions_mismatch" });
	assert.throws(() => effectiveDates({ error: "not found" }, law), { code: "invalid_versions" });
});

for (const [name, change, code] of [
	["a text that changed since it was registered", (s) => (s.files[textFile] += " "), "revision_mismatch"],
	["a text that is gone", (s) => delete s.files[textFile], "source_unavailable"],
	["dates that are gone", (s) => delete s.files[versionsFile], "source_unavailable"],
	["a revoked grant", (s) => (s.config.connectorConfiguration.grant.revoked = true), "access_denied"],
	["an old copy", (s) => (s.config.connectorConfiguration.manifest.limits.maxAgeSeconds = 60), "stale_evidence"],
	["sources in the wrong order", (s) => (s.config.regulations[0].textSource = "cfr.versions"), "configuration"],
	["the same section twice", (s) => s.config.regulations.push(s.config.regulations[0]), "duplicate_section"],
] as [string, (s: Awaited<ReturnType<typeof lawSite>>) => unknown, string][])
	test(`${name} stops the import, and nothing is written`, async (t) => {
		const s = await lawSite(t);
		change(s);
		await s.write();
		await assert.rejects(importRegulations(s.file, { clock }), { code });
		await assert.rejects(fs.stat(s.config.outputFile));
	});

test("the example is complete once its paths are filled in", async (t) => {
	const s = await lawSite(t);
	const config = JSON.parse((await example()).replaceAll("/absolute/private", s.root));
	config.localOperator.uid = process.getuid!();
	await fs.writeFile(s.file, JSON.stringify(config), { mode: 0o600 });
	// Its grant has ended by then, so the configuration is read in full and nothing is downloaded.
	const later = () => new Date("2028-01-01T00:00:00Z");
	await assert.rejects(importRegulations(s.file, { clock: later }), { code: "access_denied" });
});
