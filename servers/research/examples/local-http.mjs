import { bindMCPEvents, createFileModelCredentialResolver, loadJsonlEmitter, readPrivateJson } from "@shaleyeah/sdk";
import { loadResearchBinding } from "../dist/configuration.js";
import { ResearchServer } from "../dist/index.js";

let server, binding;
try {
	const config = await readPrivateJson(process.env.RESEARCH_HTTP_CONFIG_FILE);
	const research = await readPrivateJson(config.researchConfigFile, 8_000_000);
	if (!research.sensitiveFiles.includes(config.accessTokenFile))
		throw new Error("Access credential scanner required");
	binding = await loadResearchBinding(config.researchConfigFile);
	const principal = binding.localPrincipal;
	const owner = { customerId: principal.customerId, employeeId: principal.employeeId };
	const accessToken = await createFileModelCredentialResolver(owner)(owner, `file:${config.accessTokenFile}`, "agent");
	const emitter = await loadJsonlEmitter(config.eventConfigFile, [accessToken]);
	const toolScopes = Object.fromEntries(
		[
			["read_research_inputs", "research:read"],
			["read_research_source", "research:read"],
			["get_context_source_metadata", "research:read"],
			["read_research_evidence", "research:read"],
			["cite_research_evidence", "research:read"],
			["create_research_plan", "research:read"],
			["estimate_project_timeline", "research:read"],
			["monitor_research_progress", "research:read"],
			["draft_research_packet", "research:read"],
			["prepare_research_review", "research:review"],
			["research_review_status", "research:review"],
			["record_research_packet", "research:record"],
		].map(([name, scope]) => [name, [scope]]),
	);
	server = new ResearchServer({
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
					id: "access.research-analyst",
					version: "r1",
					connectionScopes: ["research:read"],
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
		"Research MCP HTTP startup blocked: private access, source, event and review configuration required.",
	);
	binding?.close();
	process.exitCode = 1;
}
