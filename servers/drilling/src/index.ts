#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { runMCPServer } from "@shaleyeah/sdk";
import { loadDrillingBinding } from "./configuration.js";
import { DrillingServer } from "./server.js";

export { buildDrillingPacket, reconcileDrilling } from "./drilling-packet.js";
export { DrillingPacketService } from "./drilling-service.js";
export { DrillingReviewWorkflow } from "./review-workflow.js";
export type { DrillingServerOptions } from "./server.js";
export { createDrillingTemplate, DrillingServer } from "./server.js";
export default DrillingServer;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		const file = process.env.DRILLING_CONFIG_FILE;
		runMCPServer(new DrillingServer(file ? await loadDrillingBinding(file) : {}));
	} catch {
		console.error("Drilling startup blocked: private source/task/review configuration unavailable");
		process.exitCode = 1;
	}
}
