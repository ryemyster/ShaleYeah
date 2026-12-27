import { serveLocalHttp } from "@shaleyeah/sdk";
import { loadInfrastructureBinding } from "../dist/configuration.js";
import { InfrastructureServer } from "../dist/index.js";

await serveLocalHttp({
	name: "Infrastructure",
	settings: "INFRASTRUCTURE",
	configFile: "infrastructureConfigFile",
	access: "access.infrastructure-planner",
	connectionScope: "infrastructure:read",
	toolScopes: {
		"infrastructure:read": [
			"read_infrastructure_inputs",
			"read_infrastructure_source",
			"get_context_source_metadata",
			"read_infrastructure_evidence",
			"cite_infrastructure_evidence",
			"plan_pipeline",
			"size_facilities",
			"estimate_costs",
			"assess_compliance",
			"draft_infrastructure_packet",
		],
		"infrastructure:review": ["prepare_review", "get_review_status"],
		"infrastructure:record": ["record_infrastructure_packet"],
	},
	load: loadInfrastructureBinding,
	create: (options) => new InfrastructureServer(options),
});
