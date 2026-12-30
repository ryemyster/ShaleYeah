import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as api from "../src/index.js";
import { reportFixture, who } from "./fixtures/report.js";

test("an unconfigured Reporter entry advertises no work tools", () => {
	const create = Reflect.get(api, "createReporterTemplate");
	assert.equal(typeof create, "function", "A source-bound Reporter template must be explicitly configured");
	assert.deepEqual(create().tools, []);
});

test("the configured public Reporter entry exposes 9 source-backed tools and rejects model-selected file paths", () => {
	const f = reportFixture(),
		create = Reflect.get(api, "createReporterTemplate");
	assert.equal(typeof create, "function");
	const template = create({ service: f.service, localPrincipal: who });
	assert.equal(template.tools.length, 9);
	assert.equal(template.tools.filter((tool: { type: string }) => tool.type === "command").length, 2);
	const draft = template.tools.find((tool: { name: string }) => tool.name === "draft_report");
	assert.ok(draft);
	assert.throws(() =>
		draft.inputSchema.parse({
			taskRef: { id: "task.report", revision: "r1" },
			...f.proposal,
			revision: "r1",
			outputPath: "/tmp/model-chosen",
		}),
	);
});

test("the HTTP example gives every tool a scope, because a tool without one cannot be called", async () => {
	const example = await readFile(new URL("../examples/local-http.mjs", import.meta.url), "utf8");
	const { tools } = api.createReporterTemplate({ service: reportFixture().service, localPrincipal: who });
	const forgotten = tools.filter(({ name }) => !example.includes(`"${name}"`));
	assert.deepEqual(forgotten, []);
});
