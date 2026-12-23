import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { importProduction } from "../src/import-production.js";
import { ratesFromPeriods } from "../src/period-history.js";
import { publisher, row, table } from "./fixtures/publisher.js";

const later = "2025-03-02 00:00:00.000";
const published = (t: TestContext) =>
	publisher(t, {
		"2024.csv": table(row(11, 2024, 30, 3000), row(12, 2024, 31, 2800)),
		"2025.csv": table(row(12, 2024, 31, 2790, later), row(1, 2025, 0, 0, later), row(2, 2025, 28, 2400, later)),
	});
const audited = async (file: string) =>
	(await fs.readFile(file, "utf8"))
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line));

test("published yearly files become one private history that names its sources and corrections", async (t) => {
	const p = await published(t);
	const entry = await importProduction(p.file, { clock: p.clock });
	const text = await fs.readFile(p.config.historyFile, "utf8");
	const history = JSON.parse(text);
	assert.deepEqual(history.wells[0].periods, [
		{ month: "2024-11", volume: 3000, daysProduced: 30 },
		{ month: "2024-12", volume: 2790, daysProduced: 31 },
		{ month: "2025-01", volume: 0, daysProduced: 0 },
		{ month: "2025-02", volume: 2400, daysProduced: 28 },
	]);
	assert.deepEqual(history.wells[0].superseded, [{ month: "2024-12", volume: 2800, daysProduced: 31 }]);
	const hashes = p.config.connectorConfiguration.sources.map(({ evidence }) => evidence.hash.value);
	assert.deepEqual(
		history.derivedFrom.map((item: { sha256: string }) => item.sha256),
		hashes,
	);
	const revision = createHash("sha256").update(text).digest("hex");
	assert.deepEqual(
		[entry.evidence.id, entry.evidence.revision, entry.evidence.hash.value],
		["evidence.history", revision, revision],
	);
	assert.equal(entry.evidence.asOf, "2025-02-15T00:00:00Z", "as of the newest file");
	assert.deepEqual(entry.units, [{ field: "wells.periods.volume", unit: "bbl", origin: "operator-declared" }]);
	assert.equal((await fs.stat(p.config.historyFile)).mode & 0o777, 0o600);
	const basis = { method: "volume-per-producing-day", position: "middle-of-month" } as const;
	const { periods } = ratesFromPeriods(history, { ...basis, minimumDaysProduced: 10, maximumExcludedMonths: 1 });
	assert.deepEqual(periods[0].excluded, [{ month: "2025-01", reason: "shut_in" }]);
	const events = await audited(p.config.auditFile);
	assert.equal(events.filter(({ status }) => status === "succeeded").length, 2);
	assert.deepEqual(p.requests, ["/production/2024.csv", "/production/2025.csv"]);
});

for (const [name, change, code] of [
	[
		"a file that changed since it was registered",
		(p) => {
			p.files["2024.csv"] += "\n";
		},
		"revision_mismatch",
	],
	[
		"a file that is gone",
		(p) => {
			delete p.files["2025.csv"];
		},
		"source_unavailable",
	],
	[
		"a revoked grant",
		(p) => {
			p.config.connectorConfiguration.grant.revoked = true;
		},
		"access_denied",
	],
	[
		"a file that is too old",
		(p) => {
			p.config.connectorConfiguration.manifest.limits.maxAgeSeconds = 3600;
		},
		"stale_evidence",
	],
	[
		"a location outside the allowed folder",
		(p) => {
			p.config.connectorConfiguration.sources[0].locator = "https://localhost:1/elsewhere/2024.csv";
		},
		"access_denied",
	],
	[
		"a layout for another unit",
		(p) => {
			p.config.connectorConfiguration.sources[0].units = [];
		},
		"unit_mismatch",
	],
	[
		"an account that is not enrolled",
		(p) => {
			p.config.localOperator.uid += 1;
		},
		"access_denied",
	],
] as [string, (p: Awaited<ReturnType<typeof publisher>>) => void, string][])
	test(`${name} stops the import, and no history is written`, async (t) => {
		const p = await published(t);
		change(p);
		await p.write();
		await assert.rejects(importProduction(p.file, { clock: p.clock }), { code });
		await assert.rejects(fs.stat(p.config.historyFile));
	});

test("an existing history is never replaced, because a task may rest on it", async (t) => {
	const p = await published(t);
	await importProduction(p.file, { clock: p.clock });
	const before = await fs.readFile(p.config.historyFile);
	await assert.rejects(importProduction(p.file, { clock: p.clock }), { code: "history_exists" });
	assert.deepEqual(await fs.readFile(p.config.historyFile), before);
});

test("a history that holds a configured secret is not written", async (t) => {
	const p = await published(t);
	const secret = path.join(p.root, "secret");
	await fs.writeFile(secret, "Fixture-sandstone", { mode: 0o600 });
	p.config.sensitiveFiles = [secret];
	p.config.formation = "Fixture-sandstone";
	await p.write();
	await assert.rejects(importProduction(p.file, { clock: p.clock }), { code: "unsafe_content" });
	await assert.rejects(fs.stat(p.config.historyFile));
});

test("the published example is complete once its layout and paths are filled in", async (t) => {
	const p = await published(t);
	const examples = new URL("../examples/", import.meta.url);
	const text = await fs.readFile(new URL("import-production.json", examples), "utf8");
	const example = JSON.parse(text.replaceAll("/absolute/private", p.root));
	example.layout = JSON.parse(await fs.readFile(new URL("layouts/us-co-ecmc-monthly.json", examples), "utf8"));
	example.localOperator.uid = process.getuid!();
	await fs.writeFile(p.file, JSON.stringify(example), { mode: 0o600 });
	// Its grant has ended by then, so the configuration is read in full and nothing is downloaded.
	await assert.rejects(importProduction(p.file, { clock: () => new Date("2027-06-01T00:00:00Z") }), {
		code: "access_denied",
	});
});
