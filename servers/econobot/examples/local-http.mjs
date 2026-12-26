import { serveLocalHttp } from "@shaleyeah/sdk";
import { loadEconomicBinding } from "../dist/configuration.js";
import { EconobotServer } from "../dist/index.js";

await serveLocalHttp({
	name: "Econobot",
	settings: "ECONOBOT",
	configFile: "economicConfigFile",
	access: "access.economist",
	connectionScope: "economics:read",
	toolScopes: {
		"economics:read": [
			"read_scenario_inputs",
			"read_scenario_source",
			"get_context_source_metadata",
			"calculate_scenario",
			"compare_scenarios",
		],
		"economics:scenario": ["draft_scenario", "record_scenario"],
		"economics:review": ["prepare_review", "get_review_status"],
	},
	load: loadEconomicBinding,
	create: (options) => new EconobotServer(options),
});
