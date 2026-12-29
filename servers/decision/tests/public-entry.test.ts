import assert from "node:assert/strict";
import { test } from "node:test";
import * as api from "../src/index.js";
import { investmentFixture, who, written } from "./fixtures/investment.js";

test("an unconfigured Investment entry advertises no work tools", () => {
	const create = Reflect.get(api, "createDecisionTemplate");
	assert.equal(typeof create, "function", "A source-bound Investment template must be explicitly configured");
	assert.deepEqual(create().tools, []);
});

test("the configured public Investment entry exposes 12 source-backed tools and rejects model-selected file paths", () => {
	const f = investmentFixture(),
		create = Reflect.get(api, "createDecisionTemplate");
	assert.equal(typeof create, "function");
	const template = create({ service: f.service, localPrincipal: who });
	assert.equal(template.tools.length, 12);
	assert.equal(template.tools.filter((tool: { type: string }) => tool.type === "command").length, 2);
	const draft = template.tools.find((tool: { name: string }) => tool.name === "draft_investment_packet");
	assert.ok(draft);
	assert.throws(() =>
		draft.inputSchema.parse({
			taskRef: { id: "task.investment", revision: "r1" },
			...written(f.proposal),
			revision: "r1",
			outputPath: "/tmp/model-chosen",
		}),
	);
});
