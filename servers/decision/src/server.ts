import { type MCPServer, ServerFactory, type ServerRuntimeOptions, type ServerTemplate } from "@shaleyeah/sdk";
import { type InvestmentEmployeeOptions, investmentEmployeeTools } from "./employee-tools.js";

export type DecisionServerOptions = InvestmentEmployeeOptions & ServerRuntimeOptions;
export function createDecisionTemplate(options: DecisionServerOptions = {}): ServerTemplate {
	return {
		name: "decision",
		description: "Advisory investment synthesis, bid limits and portfolio exposure with exact private human review",
		persona: {
			name: "Augustus Decidius Maximus",
			role: "Source-bound investment diligence tooling",
			expertise: [
				"Exact specialist work, review and mandate revisions",
				"Supplied economic units, periods and valuation bases",
				"Declared price, cost, funding and advisory bid limits",
				"Comparable portfolio exposure and preserved dissent",
				"Private advisory packet review without capital authority",
			],
		},
		directories: [],
		tools: investmentEmployeeTools(options),
	};
}
export const DecisionServer = function (options: DecisionServerOptions = {}) {
	if (!new.target) throw new Error("Investment Server requires constructor invocation");
	const server = new (ServerFactory.createServer(createDecisionTemplate(options)))(options);
	const stop = server.stop.bind(server);
	server.stop = async () => {
		try {
			await stop();
		} finally {
			options.close?.();
		}
	};
	return server;
} as unknown as { new (options?: DecisionServerOptions): MCPServer };
