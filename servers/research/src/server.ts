import { type MCPServer, ServerFactory, type ServerRuntimeOptions, type ServerTemplate } from "@shaleyeah/sdk";
import { type ResearchEmployeeOptions, researchEmployeeTools } from "./employee-tools.js";

export type ResearchServerOptions = ResearchEmployeeOptions & ServerRuntimeOptions;
export function createResearchTemplate(options: ResearchServerOptions = {}): ServerTemplate {
	return {
		name: "research",
		description: "Cited source research with current access, coverage and exact private human review",
		persona: {
			name: "Scientius Researchicus",
			role: "Source-backed research engineering tooling",
			expertise: [
				"Source-reported research and competitive activity",
				"Exact UTF-8 quotations and source identity",
				"Coverage, original dates and exact duplicate sections",
				"Known source disagreements and private human review",
			],
		},
		directories: [],
		tools: researchEmployeeTools(options),
	};
}
export const ResearchServer = function (options: ResearchServerOptions = {}) {
	if (!new.target) throw new Error("Research Server requires constructor invocation");
	const server = new (ServerFactory.createServer(createResearchTemplate(options)))(options);
	const stop = server.stop.bind(server);
	server.stop = async () => {
		try {
			await stop();
		} finally {
			options.close?.();
		}
	};
	return server;
} as unknown as { new (options?: ResearchServerOptions): MCPServer };
