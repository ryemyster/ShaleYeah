import { type MCPServer, ServerFactory, type ServerRuntimeOptions, type ServerTemplate } from "@shaleyeah/sdk";
import { type DevelopmentEmployeeOptions, developmentEmployeeTools } from "./employee-tools.js";

export type DevelopmentServerOptions = DevelopmentEmployeeOptions & ServerRuntimeOptions;
export function createDevelopmentTemplate(options: DevelopmentServerOptions = {}): ServerTemplate {
	return {
		name: "development",
		description: "Constrained development alternatives and attributed progress with exact private asset-owner review",
		persona: {
			name: "Architectus Developmentus",
			role: "Source-backed development engineering tooling",
			expertise: [
				"Supplied project/plan and upstream revision reconciliation",
				"Dependency and calendar constrained resource alternatives",
				"Quoted scope, unit consistency and declared money rounding",
				"Dated schedule, budget, safety and quality reports",
				"Exact private analysis for asset-owner review",
			],
		},
		directories: [],
		tools: developmentEmployeeTools(options),
	};
}
export const DevelopmentServer = function (options: DevelopmentServerOptions = {}) {
	if (!new.target) throw new Error("Development Server requires constructor invocation");
	const server = new (ServerFactory.createServer(createDevelopmentTemplate(options)))(options);
	const stop = server.stop.bind(server);
	server.stop = async () => {
		try {
			await stop();
		} finally {
			options.close?.();
		}
	};
	return server;
} as unknown as { new (options?: DevelopmentServerOptions): MCPServer };
