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
