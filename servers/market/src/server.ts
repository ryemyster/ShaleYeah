import { type MCPServer, ServerFactory, type ServerRuntimeOptions, type ServerTemplate } from "@shaleyeah/sdk";
import { type MarketEmployeeOptions, marketEmployeeTools } from "./employee-tools.js";

export type MarketServerOptions = MarketEmployeeOptions & ServerRuntimeOptions;
export function createMarketTemplate(options: MarketServerOptions = {}): ServerTemplate {
	return {
		name: "market",
		description: "Dated market comparisons and operator scenarios with exact private human review",
		persona: {
			name: "Mercatus Analyticus",
			role: "Market analysis support",
			expertise: [
				"Dated benchmark, regional and realized prices",
				"Heat-content conversion with a stated source",
				"Explicit operator scenarios",
				"Private packets for commercial human review",
			],
		},
		directories: [],
		tools: marketEmployeeTools(options),
	};
}
export const MarketServer = function (options: MarketServerOptions = {}) {
	if (!new.target) throw new Error("Market Server requires constructor invocation");
	const server = new (ServerFactory.createServer(createMarketTemplate(options)))(options);
	const stop = server.stop.bind(server);
	server.stop = async () => {
		try {
			await stop();
		} finally {
			options.close?.();
		}
	};
	return server;
} as unknown as { new (options?: MarketServerOptions): MCPServer };
