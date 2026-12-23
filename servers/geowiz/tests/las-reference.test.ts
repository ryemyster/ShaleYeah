import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseLASFile } from "../src/tools/las-parse.js";
import { reviewLAS } from "../src/tools/las-review.js";

const oracle = JSON.parse(fs.readFileSync(new URL("reference/oracle.json", import.meta.url), "utf8"));
for (const reference of oracle.cases) {
	test(`pinned independent parser sample: ${reference.file}`, () => {
		const file = fileURLToPath(new URL(`reference/${reference.file}`, import.meta.url));
		assert.equal(createHash("sha256").update(fs.readFileSync(file)).digest("hex"), reference.sha256);
		if (reference.geowizDiagnostic) {
			assert.throws(() => parseLASFile(file), { code: reference.geowizDiagnostic });
			return;
		}
		const result = parseLASFile(file);
		assert.equal(Number(result.version), Number(reference.reference.version));
		assert.equal(result.depth_start, reference.reference.start);
		assert.equal(result.depth_stop, reference.reference.stop);
		assert.equal(result.depth_step, reference.reference.step);
		assert.equal(result.null_value, reference.reference.null);
		assert.deepEqual([result.well_name, result.company], [reference.reference.well, reference.reference.company]);
		assert.deepEqual(
			result.curves.map(({ name, unit }) => ({ name, unit })),
			reference.reference.curves,
		);
		assert.deepEqual(
			result.depth_data.map((_, index) =>
				result.curves.map((curve) => (Number.isNaN(curve.data[index]) ? null : curve.data[index])),
			),
			reference.reference.data,
		);
		assert.equal(
			reviewLAS(result).derived.densityPorosity,
			null,
			"unitless MDEN cannot become a calibrated density assumption",
		);
	});
}

test("signed zero and small negative observations survive an explicitly corrected test derivative", () => {
	const reference = oracle.cases.find((entry: { file: string }) => entry.file.endsWith("small-neg-values.las"));
	const original = fs.readFileSync(new URL(`reference/${reference.file}`, import.meta.url), "utf8");
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), "geowiz-public-derivative-"));
	try {
		const file = path.join(directory, "corrected-stop.las");
		fs.writeFileSync(file, original.replace("1660.0000", "1669.7500"));
		const parsed = parseLASFile(file);
		assert.deepEqual(
			parsed.curves[2].data,
			reference.reference.data.map((row: number[]) => row[2]),
		);
	} finally {
		fs.rmSync(directory, { recursive: true, force: true });
	}
});

test("wrapping a log, or writing it as LAS 1.2, changes no measurement", () => {
	const samples = new URL("reference/lasio-0.32/", import.meta.url);
	const original = fs.readFileSync(new URL("sample_2.0.las", samples), "utf8");
	const [head, data] = original.split(/(?<=~A[^\n]*\n)/);
	const wrapped = data.replace(/^(\s*\S+)((?:\s+\S+){4})(.*)$/gm, "$1\n$2\n$3");
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), "geowiz-wrapped-"));
	const parse = (text: string) => {
		const file = path.join(directory, "log.las");
		fs.writeFileSync(file, text);
		return parseLASFile(file);
	};
	try {
		const layout = head.replace(/WRAP\.(\s+)NO/, "WRAP.$1YES");
		assert.notEqual(layout, head);
		const { content_hash: _one, ...expected } = parse(original);
		const { content_hash: _two, ...actual } = parse(layout + wrapped);
		assert.deepEqual(actual, expected);
		const older = parseLASFile(fileURLToPath(new URL("sample_1.2.las", samples)));
		assert.deepEqual(
			older.curves.map(({ data: values }) => values),
			expected.curves.map(({ data: values }) => values),
		);
		assert.throws(
			() => parse(layout + wrapped.trimEnd().replace(/\n[^\n]*$/, "")),
			{ code: "invalid_data" },
			"a cut depth",
		);
		assert.throws(() => parse(head.replace(/WRAP\.(\s+)NO/, "WRAP.$1MAYBE") + data), { code: "unsupported_layout" });
		assert.throws(() => parse(original.replace(/VERS\.(\s+)2\.0/, "VERS.$13.0")), { code: "unsupported_version" });
	} finally {
		fs.rmSync(directory, { recursive: true, force: true });
	}
});
