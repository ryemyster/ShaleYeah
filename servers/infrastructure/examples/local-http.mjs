import { bindMCPEvents, createFileModelCredentialResolver, loadJsonlEmitter, readPrivateJson } from "@shaleyeah/sdk";
import { loadInfrastructureBinding } from "../dist/configuration.js";
import { InfrastructureServer } from "../dist/index.js";

let server, binding;
try {
	const config = await readPrivateJson(process.env.INFRASTRUCTURE_HTTP_CONFIG_FILE);
	const infrastructure = await readPrivateJson(config.infrastructureConfigFile, 8_000_000);
	if (!infrastructure.sensitiveFiles.includes(config.accessTokenFile))
		throw new Error("Access credential scanner required");
	binding = await loadInfrastructureBinding(config.infrastructureConfigFile);
	const principal = binding.localPrincipal;
	const owner = { customerId: principal.customerId, employeeId: principal.employeeId };
	const accessToken = await createFileModelCredentialResolver(owner)(owner, `file:${config.accessTokenFile}`, "agent");
	const emitter = await loadJsonlEmitter(config.eventConfigFile, [accessToken]);
	const toolScopes = Object.fromEntries(
		[
			["read_infrastructure_inputs", "infrastructure:read"],
			["read_infrastructure_source", "infrastructure:read"],
			["get_context_source_metadata", "infrastructure:read"],
			["read_infrastructure_evidence", "infrastructure:read"],
			["cite_infrastructure_evidence", "infrastructure:read"],
			["plan_pipeline", "infrastructure:read"],
			["size_facilities", "infrastructure:read"],
			["estimate_costs", "infrastructure:read"],
			["assess_compliance", "infrastructure:read"],
			["draft_infrastructure_packet", "infrastructure:read"],
			["prepare_infrastructure_review", "infrastructure:review"],
			["infrastructure_review_status", "infrastructure:review"],
			["record_infrastructure_packet", "infrastructure:record"],
		].map(([name, scope]) => [name, [scope]]),
	);
	server = new InfrastructureServer({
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
					id: "access.infrastructure-planner",
					version: "r1",
					connectionScopes: ["infrastructure:read"],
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
		"Infrastructure MCP HTTP startup blocked: private access, source, event and review configuration required.",
	);
	binding?.close();
	process.exitCode = 1;
}
