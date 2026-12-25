import {
	bindMCPEvents,
	createFileModelCredentialResolver,
	loadHostModels,
	loadJsonlEmitter,
	readPrivateJson,
} from "@shaleyeah/sdk";
import { loadGeologyBinding } from "../dist/configuration.js";
import { GeowizServer } from "../dist/index.js";

let server, binding;
try {
	const config = await readPrivateJson(process.env.GEOWIZ_HTTP_CONFIG_FILE);
	const geology = await readPrivateJson(config.geologyConfigFile, 8_000_000);
	if (!geology.sensitiveFiles.includes(config.accessTokenFile)) throw new Error("Access credential scanner required");
	const { credentials, modelRuntime } = await loadHostModels("GEOWIZ");
	binding = await loadGeologyBinding(config.geologyConfigFile, { credentials });
	const principal = binding.localPrincipal;
	const owner = { customerId: principal.customerId, employeeId: principal.employeeId };
	const accessToken = await createFileModelCredentialResolver(owner)(owner, `file:${config.accessTokenFile}`, "agent");
	const emitter = await loadJsonlEmitter(config.eventConfigFile, [accessToken]);
	const toolScopes = Object.fromEntries(
		[
			["analyze_formation", "source:read"],
			["process_well_logs", "source:read"],
			["assess_quality", "source:read"],
			["review_dataset", "source:read"],
			["fetch_source", "source:read"],
			["get_source_status", "source:read"],
			["get_context_source_metadata", "source:read"],
			["get_model_profile", "source:read"],
			["draft_finding", "geowiz:review"],
			["prepare_review", "geowiz:review"],
			["get_review_status", "geowiz:review"],
			["save_finding", "geowiz:save"],
		].map(([name, scope]) => [name, [scope]]),
	);
	process.env.PORT ??= "3001";
	server = new GeowizServer({
		...binding,
		modelRuntime,
		// Only for clients that send the task's event data, such as the Geologist. Others are refused then.
		events: config.requireCorrelation ? bindMCPEvents(emitter) : undefined,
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
					id: "access.geologist",
					version: "r1",
					connectionScopes: ["source:read"],
					toolScopes,
					resourceScopes: {},
				},
				audit: async (event) => {
					await emitter.emit(
						"tool",
						event.decision === "allow" ? "succeeded" : "blocked",
						event.decision === "deny" ? { errorCode: "access_denied" } : {},
					);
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
	console.error("Geowiz HTTP startup blocked: private access, source, event and review configuration required.");
	binding?.close();
	process.exitCode = 1;
}
