import assert from "node:assert/strict";
import { test } from "node:test";
import * as api from "../src/index.js";
import { infrastructureFixture, who, written } from "./fixtures/infrastructure.js";

test("an unconfigured Infrastructure entry advertises no work tools", () => {
	const create = Reflect.get(api, "createInfrastructureTemplate");
	assert.equal(typeof create, "function", "A source-bound Infrastructure template must be explicitly configured");
	assert.deepEqual(create().tools, []);
});

test("the configured public Infrastructure entry exposes 13 source-backed tools and rejects model-selected file paths", () => {
	const f = infrastructureFixture(),
		create = Reflect.get(api, "createInfrastructureTemplate");
	assert.equal(typeof create, "function");
	const template = create({ service: f.service, localPrincipal: who });
	assert.equal(template.tools.length, 13);
	assert.equal(template.tools.filter((tool: { type: string }) => tool.type === "command").length, 2);
	const draft = template.tools.find((tool: { name: string }) => tool.name === "draft_infrastructure_packet");
	assert.ok(draft);
	assert.throws(() =>
		draft.inputSchema.parse({
			taskRef: { id: "task.infrastructure", revision: "r1" },
			...written(f.proposal),
			revision: "r1",
			outputPath: "/tmp/model-chosen",
		}),
	);
});
