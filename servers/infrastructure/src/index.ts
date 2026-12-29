#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { runMCPServer } from "@shaleyeah/sdk";
import { loadInfrastructureBinding } from "./configuration.js";
import { InfrastructureServer } from "./server.js";

export { buildInfrastructurePacket, reconcileInfrastructure } from "./infrastructure-packet.js";
export { InfrastructurePacketService } from "./infrastructure-service.js";
export { InfrastructureReviewWorkflow } from "./review-workflow.js";
export type { InfrastructureServerOptions } from "./server.js";
export { createInfrastructureTemplate, InfrastructureServer } from "./server.js";
export default InfrastructureServer;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		const file = process.env.INFRASTRUCTURE_CONFIG_FILE;
		runMCPServer(new InfrastructureServer(file ? await loadInfrastructureBinding(file) : {}));
	} catch {
		console.error("Infrastructure startup blocked: private source/task/review configuration unavailable");
		process.exitCode = 1;
	}
}
