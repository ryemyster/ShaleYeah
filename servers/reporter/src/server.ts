import { type MCPServer, ServerFactory, type ServerRuntimeOptions, type ServerTemplate } from "@shaleyeah/sdk";
import { type ReporterEmployeeOptions, reporterEmployeeTools } from "./employee-tools.js";

export type ReporterOptions = ReporterEmployeeOptions & ServerRuntimeOptions;
export function createReporterTemplate(options: ReporterOptions = {}): ServerTemplate {
	return {
		name: "reporter",
		description: "Private reports from reviewed work of other employees, and exact private human review",
		persona: {
			name: "Scriptor Reporticus Maximus",
			role: "Reporting tooling",
			expertise: [
				"Reports that keep every value of their sources",
				"Open points and disclosures",
				"Private human review",
			],
		},
		directories: [],
		tools: reporterEmployeeTools(options),
	};
}
export const ReporterServer = function (options: ReporterOptions = {}) {
	if (!new.target) throw new Error("Reporter Server requires constructor invocation");
	const server = new (ServerFactory.createServer(createReporterTemplate(options)))(options);
	const stop = server.stop.bind(server);
	server.stop = async () => {
		try {
			await stop();
		} finally {
			options.close?.();
		}
	};
	return server;
} as unknown as { new (options?: ReporterOptions): MCPServer };
