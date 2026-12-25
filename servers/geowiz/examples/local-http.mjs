import { loadHostModels, serveLocalHttp } from "@shaleyeah/sdk";
import { loadGeologyBinding } from "../dist/configuration.js";
import { GeowizServer } from "../dist/index.js";

process.env.PORT ??= "3001";
await serveLocalHttp({
	name: "Geowiz",
	settings: "GEOWIZ",
	configFile: "geologyConfigFile",
	access: "access.geologist",
	connectionScope: "source:read",
	toolScopes: {
		"source:read": [
			"analyze_formation",
			"process_well_logs",
			"assess_quality",
			"review_dataset",
			"fetch_source",
			"get_source_status",
			"get_context_source_metadata",
			"get_model_profile",
		],
		"geowiz:review": ["draft_finding", "prepare_review", "get_review_status"],
		"geowiz:save": ["save_finding"],
	},
	// Clients such as Claude Desktop send no event data. `requireCorrelation` in the settings refuses them.
	correlation: "configured",
	load: async (file) => {
		const { credentials, modelRuntime } = await loadHostModels("GEOWIZ");
		return { ...(await loadGeologyBinding(file, { credentials })), modelRuntime };
	},
	create: (options) => new GeowizServer(options),
});
