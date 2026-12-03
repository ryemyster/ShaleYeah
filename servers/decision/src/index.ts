#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { runMCPServer } from "@shaleyeah/sdk";
import { loadInvestmentBinding } from "./configuration.js";
import { DecisionServer } from "./server.js";

export type {
	InvestmentCorpus,
	InvestmentPlan,
	InvestmentPolicy,
	InvestmentProposal,
} from "./investment-packet.js";
export { buildInvestmentPacket, reconcileInvestment } from "./investment-packet.js";
export type { InvestmentServiceOptions, InvestmentSource } from "./investment-service.js";
export { InvestmentPacketService } from "./investment-service.js";
export type { InvestmentReviewOptions } from "./review-workflow.js";
export { InvestmentReviewWorkflow, parseInvestmentReviewPolicy } from "./review-workflow.js";
export type { DecisionServerOptions } from "./server.js";
export { createDecisionTemplate, DecisionServer } from "./server.js";
export type { InvestmentSnapshotHookOptions } from "./source-hooks.js";
export { createInvestmentSnapshotHook } from "./source-hooks.js";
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
