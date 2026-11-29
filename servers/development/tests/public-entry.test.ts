import assert from "node:assert/strict";
import { test } from "node:test";
import * as api from "../src/index.js";
import { developmentFixture, who } from "./fixtures/development.js";

test("the public Development entry cannot expose unsupported program/cost/risk heuristics or global LLM helpers", () => {
	for (const name of [
		"deriveDefaultDevelopmentOutlook",
		"synthesizeDevelopmentAnalysisWithLLM",
		"deriveDevelopmentPhases",
		"deriveProgressReport",
		"synthesizeDevelopmentOutlookWithLLM",
		"synthesizeDevelopmentPhasesWithLLM",
	]) {
		assert.equal(Object.hasOwn(api, name), false, `${name} must not remain a source-less public path`);
	}
});

test("an unconfigured Development entry advertises no work tools", () => {
	const create = Reflect.get(api, "createDevelopmentTemplate");
	assert.equal(typeof create, "function", "A source-bound Development template must be explicitly configured");
	assert.deepEqual(create().tools, []);
});

test("the configured public Development entry exposes 12 source-backed tools and rejects model-selected file paths", () => {
	const f = developmentFixture(),
		create = Reflect.get(api, "createDevelopmentTemplate");
	assert.equal(typeof create, "function");
	const template = create({ service: f.service, localPrincipal: who });
	assert.equal(template.tools.length, 12);
	assert.equal(template.tools.filter((tool: { type: string }) => tool.type === "command").length, 2);
	const draft = template.tools.find((tool: { name: string }) => tool.name === "draft_development_packet");
	assert.ok(draft);
	assert.throws(() =>
		draft.inputSchema.parse({
			taskRef: { id: "task.development", revision: "r1" },
			proposal: f.proposal,
			revision: "r1",
			outputPath: "/tmp/model-chosen",
		}),
	);
});
