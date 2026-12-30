/** The schema that a model must satisfy is published for operators in docs/model-trial. */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { test } from "node:test";
import type { ModelInput, ModelRuntime } from "@shaleyeah/sdk";
import { annotateLAS } from "../src/formation-synthesis.js";
import type { LASReview } from "../src/tools/las-review.js";

test("the published synthesis schema is exactly the one that Geowiz sends", async () => {
	const published = JSON.parse(await fs.readFile(new URL("fixtures/synthesis-schema.json", import.meta.url), "utf8"));
	let sent: ModelInput | undefined;
	const runtime = {
		generate: async (request: ModelInput) => {
			sent = request;
			return { output: { note: "Reviewed", evidenceIds: ["curve:GR"] }, metadata: {} };
		},
	} as unknown as ModelRuntime;
	const observation = { evidenceId: "curve:GR", curve: "GR", unit: "GAPI", validPoints: 2, nullPoints: 0 };
	const review = { observations: [observation] } as unknown as LASReview;
	assert.equal((await annotateLAS(review, runtime)).status, "unreviewed");
	assert.deepEqual(sent?.schema, published);
});

const measured = {
	evidenceId: "curve:NPHI",
	curve: "NPHI",
	unit: "",
	validPoints: 17,
	nullPoints: 4,
	statistics: { min: 0.117, max: 0.142, mean: 0.1315 },
};
const review = { observations: [measured] } as unknown as LASReview;
const writes = (note: string) =>
	({
		generate: async () => ({ output: { note, evidenceIds: ["curve:NPHI"] }, metadata: {} }),
	}) as unknown as ModelRuntime;

test("a note with a number that nobody measured is left out", async () => {
	// Both sentences are from a rehearsal. An employee reads the note as a result, and so does the check of its answer.
	for (const note of ["NPHI is missing 4 points (75% valid).", "Coverage is limited to 71,000 ft."])
		assert.deepEqual(await annotateLAS(review, writes(note)), {
			status: "invalid_output",
			errorCode: "invented_number",
		});
	const fine = await annotateLAS(review, writes("NPHI has 17 valid points and 4 gaps, between 0.117 and 0.142."));
	assert.equal(fine.status, "unreviewed");
});

test("a note that takes too long is left out, and the caller's own stop still stops the analysis", async () => {
	const slow = {
		generate: ({ signal }: ModelInput) =>
			new Promise((_resolve, reject) => signal?.addEventListener("abort", () => reject(new Error("stopped")))),
	} as unknown as ModelRuntime;
	assert.deepEqual(await annotateLAS(review, slow, undefined, 5), { status: "too_slow" });
	const caller = new AbortController();
	const running = annotateLAS(review, slow, caller.signal, 60_000);
	caller.abort();
	await assert.rejects(running, { code: "cancelled" });
});
