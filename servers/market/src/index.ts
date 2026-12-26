#!/usr/bin/env node
/** Measures the CI of one agent. This line does not stay (#1210). */
import { pathToFileURL } from "node:url";
import { runMCPServer } from "@shaleyeah/sdk";
import { loadMarketBinding } from "./configuration.js";
import { MarketServer } from "./server.js";

export { buildMarketScenario } from "./market-scenario.js";
export { MarketScenarioService } from "./market-service.js";
export { MarketReviewWorkflow } from "./review-workflow.js";
export type { MarketServerOptions } from "./server.js";
export { createMarketTemplate, MarketServer } from "./server.js";
export default MarketServer;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		const file = process.env.MARKET_CONFIG_FILE;
		runMCPServer(new MarketServer(file ? await loadMarketBinding(file) : {}));
	} catch {
		console.error("Market startup blocked: private source/task/review configuration unavailable");
		process.exitCode = 1;
	}
}
