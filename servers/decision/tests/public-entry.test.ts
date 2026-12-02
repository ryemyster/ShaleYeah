import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import * as api from "../src/index.js";
import { investmentFixture, who } from "./fixtures/investment.js";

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
			proposal: f.proposal,
			revision: "r1",
			outputPath: "/tmp/model-chosen",
		}),
	);
});

test("the shipped HTTP access policy covers the actual Investment tools with the required scopes", () => {
	const f = investmentFixture();
	const template = api.createDecisionTemplate({ service: f.service, localPrincipal: who });
	const example = fs.readFileSync(new URL("../examples/local-http.mjs", import.meta.url), "utf8");
	const pairs = [...example.matchAll(/\["([a-z_]+)", "(investment:[a-z-]+)"\]/g)].map((match) => [match[1], match[2]]);
	const scopes = Object.fromEntries(pairs);
	assert.equal(pairs.length, Object.keys(scopes).length);
	assert.deepEqual(Object.keys(scopes).sort(), template.tools.map((tool) => tool.name).sort());
	for (const tool of template.tools) {
		const required = ["prepare_investment_review", "investment_review_status"].includes(tool.name)
			? "investment:review"
			: tool.name === "record_investment_packet"
				? "investment:record"
				: "investment:read";
		assert.equal(scopes[tool.name], required, tool.name);
	}
});
