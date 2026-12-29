import { serveLocalHttp } from "@shaleyeah/sdk";
import { loadDevelopmentBinding } from "../dist/configuration.js";
import { DevelopmentServer } from "../dist/index.js";

await serveLocalHttp({
	name: "Development",
	settings: "DEVELOPMENT",
	configFile: "developmentConfigFile",
	access: "access.development-planner",
	connectionScope: "development:read",
	toolScopes: {
		"development:read": [
			"read_development_inputs",
			"read_development_source",
			"get_context_source_metadata",
			"read_development_evidence",
			"cite_development_evidence",
			"create_development_plan",
			"estimate_project_timeline",
			"monitor_development_progress",
			"draft_development_packet",
		],
		"development:review": ["prepare_review", "get_review_status"],
		"development:record": ["record_development_packet"],
	},
	load: loadDevelopmentBinding,
	create: (options) => new DevelopmentServer(options),
});
