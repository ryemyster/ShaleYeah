import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import { loadResearchBinding } from "../src/configuration.js";
import { createResearchTemplate } from "../src/index.js";
import { localBindingFixture } from "./fixtures/local-binding.js";

test("the HTTP example maps every current public tool to its existing read, review or record scope", async () => {
	const text = await fs.readFile(new URL("../examples/local-http.mjs", import.meta.url), "utf8");
	const initializers = [...text.matchAll(/^\tconst toolScopes = ([\s\S]*?^\t\));$/gm)].map((match) => match[1]);
	assert.equal(initializers.length, 1);
	// Evaluate only the repository-owned literal map, without loading or starting the HTTP launcher.
	const scopes: Record<string, string[]> = JSON.parse(
		JSON.stringify(new vm.Script(`(${initializers[0]})`).runInNewContext(Object.create(null), { timeout: 100 })),
	);
	const fixture = await localBindingFixture({ liveClock: true });
	const binding = await loadResearchBinding(fixture.file);
	try {
		const tools = createResearchTemplate(binding).tools;
		assert.ok(tools.length > 0);
		assert.deepEqual(Object.keys(scopes).sort(), tools.map((tool) => tool.name).sort());
		for (const tool of tools) {
			const scope =
				tool.name === "record_research_packet"
					? "record"
					: ["prepare_research_review", "research_review_status"].includes(tool.name)
						? "review"
						: "read";
			assert.deepEqual(scopes[tool.name], [`research:${scope}`], tool.name);
		}
	} finally {
		binding.close();
		await fixture.close();
	}
});
