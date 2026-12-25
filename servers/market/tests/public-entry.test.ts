import assert from "node:assert/strict";
import { test } from "node:test";
import { createMarketTemplate, MarketServer } from "../src/index.js";
import { employeeFixture, who } from "./fixtures/employee.js";

test("a server without a task offers no tools, and stopping it closes what it was given", async () => {
	assert.deepEqual(createMarketTemplate().tools, []);
	let closed = false;
	const server = new MarketServer({ close: () => (closed = true) });
	await server.stop();
	assert.equal(closed, true);
	assert.throws(() => Reflect.apply(MarketServer, undefined, []), /constructor/);
});

test("every tool works on the sources of the task, and none takes a file, an address or a price from the model", () => {
	const { tools } = createMarketTemplate({ service: employeeFixture().service, localPrincipal: who });
	assert.deepEqual(
		tools.map(({ name, type }) => [name, type]),
		[
			["read_market_inputs", "query"],
			["read_market_source", "query"],
			["get_context_source_metadata", "query"],
			["calculate_market_scenarios", "query"],
			["draft_market_scenario", "query"],
			["prepare_market_review", "command"],
			["market_review_status", "query"],
			["record_market_scenarios", "command"],
		],
	);
	const calculate = tools.find(({ name }) => name === "calculate_market_scenarios");
	const taskRef = { id: "task.market", revision: "r1" };
	assert.ok(calculate?.inputSchema.safeParse({ taskRef }).success);
	for (const extra of [{ sourceFile: "/tmp/prices.json" }, { url: "https://example.org" }, { price: 80 }])
		assert.equal(calculate?.inputSchema.safeParse({ taskRef, ...extra }).success, false);
});
