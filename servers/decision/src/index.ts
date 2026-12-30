#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { runMCPServer } from "@shaleyeah/sdk";
import { loadInvestmentBinding } from "./configuration.js";
import { DecisionServer } from "./server.js";

export { buildInvestmentPacket, reconcileInvestment } from "./investment-packet.js";
export { InvestmentPacketService } from "./investment-service.js";
export { InvestmentReviewWorkflow } from "./review-workflow.js";
export type { DecisionServerOptions } from "./server.js";
export { createDecisionTemplate, DecisionServer } from "./server.js";
export default DecisionServer;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		const file = process.env.DECISION_CONFIG_FILE;
		runMCPServer(new DecisionServer(file ? await loadInvestmentBinding(file) : {}));
	} catch {
		console.error("Investment startup blocked: private source/task/review configuration unavailable");
		process.exitCode = 1;
	}
}
