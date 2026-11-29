import { bindMCPEvents, createFileModelCredentialResolver, loadJsonlEmitter, readPrivateJson } from "@shaleyeah/sdk";
import { loadDevelopmentBinding } from "../dist/configuration.js";
import { DevelopmentServer } from "../dist/index.js";

let server, binding;
try {
	const config = await readPrivateJson(process.env.DEVELOPMENT_HTTP_CONFIG_FILE);
	const development = await readPrivateJson(config.developmentConfigFile, 8_000_000);
	if (!development.sensitiveFiles.includes(config.accessTokenFile))
		throw new Error("Access credential scanner required");
	binding = await loadDevelopmentBinding(config.developmentConfigFile);
	const principal = binding.localPrincipal;
	const owner = { customerId: principal.customerId, employeeId: principal.employeeId };
	const accessToken = await createFileModelCredentialResolver(owner)(owner, `file:${config.accessTokenFile}`, "agent");
	const emitter = await loadJsonlEmitter(config.eventConfigFile, [accessToken]);
	const toolScopes = Object.fromEntries(
		[
			["read_development_inputs", "development:read"],
			["read_development_source", "development:read"],
			["get_context_source_metadata", "development:read"],
			["read_development_evidence", "development:read"],
			["cite_development_evidence", "development:read"],
			["create_development_plan", "development:read"],
			["estimate_project_timeline", "development:read"],
			["monitor_development_progress", "development:read"],
			["draft_development_packet", "development:read"],
			["prepare_development_review", "development:review"],
			["development_review_status", "development:review"],
			["record_development_packet", "development:record"],
		].map(([name, scope]) => [name, [scope]]),
	);
	server = new DevelopmentServer({
		...binding,
		events: bindMCPEvents(emitter),
		dataPath: config.dataPath,
		http: {
			access: {
				mode: "local",
				principal,
				accessToken,
				bindHost: "127.0.0.1",
				allowedHosts: ["127.0.0.1"],
				allowedOrigins: [],
				policy: {
					id: "access.development-planner",
					version: "r1",
					connectionScopes: ["development:read"],
					toolScopes,
					resourceScopes: {},
				},
				audit: async (event) => {
					await emitter.emit("tool", event.decision === "allow" ? "succeeded" : "denied", {
						error: event.decision === "deny" ? { code: "access_denied", classification: "auth_required" } : undefined,
					});
				},
			},
		},
	});
	await server.initialize();
	const close = async () => {
		await server.stop();
		binding.close();
	};
	process.once("SIGINT", close);
	process.once("SIGTERM", close);
} catch {
	console.error(
		"Development MCP HTTP startup blocked: private access, source, event and review configuration required.",
	);
	binding?.close();
	process.exitCode = 1;
}
