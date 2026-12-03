#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { runMCPServer } from "@shaleyeah/sdk";
import { loadDevelopmentBinding } from "./configuration.js";
import { DevelopmentServer } from "./server.js";

export type {
	DevelopmentCorpus,
	DevelopmentPlan,
	DevelopmentPolicy,
	DevelopmentProposal,
} from "./development-packet.js";
export { buildDevelopmentPacket, reconcileDevelopment } from "./development-packet.js";
export type { DevelopmentServiceOptions, DevelopmentSource } from "./development-service.js";
export { DevelopmentPacketService } from "./development-service.js";
export type { DevelopmentReviewOptions } from "./review-workflow.js";
export { DevelopmentReviewWorkflow, parseDevelopmentReviewPolicy } from "./review-workflow.js";
export type { DevelopmentServerOptions } from "./server.js";
export { createDevelopmentTemplate, DevelopmentServer } from "./server.js";
export type { DevelopmentSnapshotHookOptions } from "./source-hooks.js";
export { createDevelopmentSnapshotHook } from "./source-hooks.js";
export default DevelopmentServer;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		const file = process.env.DEVELOPMENT_CONFIG_FILE;
		runMCPServer(new DevelopmentServer(file ? await loadDevelopmentBinding(file) : {}));
	} catch {
		console.error("Development startup blocked: private source/task/review configuration unavailable");
		process.exitCode = 1;
	}
}
