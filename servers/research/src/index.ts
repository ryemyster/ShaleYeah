#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { runMCPServer } from "@shaleyeah/sdk";
import { loadResearchBinding } from "./configuration.js";
import { ResearchServer } from "./server.js";

export { buildResearchPacket, inspectResearchSources } from "./research-packet.js";
export { ResearchPacketService } from "./research-service.js";
export { ResearchReviewWorkflow } from "./review-workflow.js";
export type { ResearchServerOptions } from "./server.js";
export { createResearchTemplate, ResearchServer } from "./server.js";
export default ResearchServer;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		const file = process.env.RESEARCH_CONFIG_FILE;
		runMCPServer(new ResearchServer(file ? await loadResearchBinding(file) : {}));
	} catch {
		console.error("Research startup blocked: private source/task/review configuration unavailable");
		process.exitCode = 1;
	}
}
