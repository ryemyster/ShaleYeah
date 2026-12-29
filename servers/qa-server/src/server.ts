import { type MCPServer, ServerFactory, type ServerRuntimeOptions, type ServerTemplate } from "@shaleyeah/sdk";
import { type QAEmployeeOptions, qaEmployeeTools } from "./employee-tools.js";

export type QAOptions = QAEmployeeOptions & ServerRuntimeOptions;
export function createQATemplate(options: QAOptions = {}): ServerTemplate {
	return {
		name: "qa",
		description: "Observed data quality checks and exact private human-reviewed dispositions",
		persona: {
			name: "Testius Validatus",
			role: "Quality assurance tooling",
			expertise: ["Configured data assertions", "Traceable defect evidence"],
		},
		directories: [],
		tools: qaEmployeeTools(options),
	};
}
export const QAServer = function (options: QAOptions = {}) {
	if (!new.target) throw new Error("QA Server requires constructor invocation");
	const server = new (ServerFactory.createServer(createQATemplate(options)))(options);
	const stop = server.stop.bind(server);
	server.stop = async () => {
		try {
			await stop();
		} finally {
			options.close?.();
		}
	};
	return server;
} as unknown as { new (options?: QAOptions): MCPServer };
