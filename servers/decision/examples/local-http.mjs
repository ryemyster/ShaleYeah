import { bindMCPEvents, createFileModelCredentialResolver, loadJsonlEmitter, readPrivateJson } from "@shaleyeah/sdk";
import { loadInvestmentBinding } from "../dist/configuration.js";
import { DecisionServer } from "../dist/index.js";

let server, binding;
try {
	const config = await readPrivateJson(process.env.DECISION_HTTP_CONFIG_FILE);
	const investment = await readPrivateJson(config.investmentConfigFile, 8_000_000);
	if (!investment.sensitiveFiles.includes(config.accessTokenFile))
		throw new Error("Access credential scanner required");
	binding = await loadInvestmentBinding(config.investmentConfigFile);
	const principal = binding.localPrincipal;
	const owner = { customerId: principal.customerId, employeeId: principal.employeeId };
	const accessToken = await createFileModelCredentialResolver(owner)(owner, `file:${config.accessTokenFile}`, "agent");
	const emitter = await loadJsonlEmitter(config.eventConfigFile, [accessToken]);
	const toolScopes = Object.fromEntries(
		[
			["read_investment_inputs", "investment:read"],
			["read_investment_source", "investment:read"],
			["get_context_source_metadata", "investment:read"],
			["read_investment_evidence", "investment:read"],
			["cite_investment_evidence", "investment:read"],
			["plan_pipeline", "investment:read"],
			["size_facilities", "investment:read"],
			["estimate_costs", "investment:read"],
			["assess_compliance", "investment:read"],
			["draft_investment_packet", "investment:read"],
			["prepare_investment_review", "investment:review"],
			["investment_review_status", "investment:review"],
			["record_investment_packet", "investment:record"],
		].map(([name, scope]) => [name, [scope]]),
	);
	server = new DecisionServer({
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
					id: "access.investment-chair",
					version: "r1",
					connectionScopes: ["investment:read"],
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
		"Investment MCP HTTP startup blocked: private access, source, event and review configuration required.",
	);
	binding?.close();
	process.exitCode = 1;
}
