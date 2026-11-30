import { type MCPServer, ServerFactory, type ServerRuntimeOptions, type ServerTemplate } from "@shaleyeah/sdk";
import { type InfrastructureEmployeeOptions, infrastructureEmployeeTools } from "./employee-tools.js";

export type InfrastructureServerOptions = InfrastructureEmployeeOptions & ServerRuntimeOptions;
export function createInfrastructureTemplate(options: InfrastructureServerOptions = {}): ServerTemplate {
	return {
		name: "infrastructure",
		description:
			"Source-bound infrastructure capacity, geographic coverage, quotes and constraints with exact private human review",
		persona: {
			name: "Structura Ingenious",
			role: "Source-bound infrastructure planning tooling",
			expertise: [
				"Supplied project/plan and source revision reconciliation",
				"Peak flow, compatible units and explicit available capacity",
				"Quoted scope, unit consistency and declared money rounding",
				"Declared CRS/extent/coverage and missing layer constraints",
				"Exact private constraints/options for planning-owner review",
			],
		},
		directories: [],
		tools: infrastructureEmployeeTools(options),
	};
}
export const InfrastructureServer = function (options: InfrastructureServerOptions = {}) {
	if (!new.target) throw new Error("Infrastructure Server requires constructor invocation");
	const server = new (ServerFactory.createServer(createInfrastructureTemplate(options)))(options);
	const stop = server.stop.bind(server);
	server.stop = async () => {
		try {
			await stop();
		} finally {
			options.close?.();
		}
	};
	return server;
} as unknown as { new (options?: InfrastructureServerOptions): MCPServer };
