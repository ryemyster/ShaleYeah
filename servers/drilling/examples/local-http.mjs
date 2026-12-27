import { serveLocalHttp } from "@shaleyeah/sdk";
import { loadDrillingBinding } from "../dist/configuration.js";
import { DrillingServer } from "../dist/index.js";

await serveLocalHttp({
	name: "Drilling",
	settings: "DRILLING",
	configFile: "drillingConfigFile",
	access: "access.drilling-engineer",
	connectionScope: "drilling:read",
	toolScopes: {
		"drilling:read": [
			"read_drilling_inputs",
			"read_drilling_source",
			"get_context_source_metadata",
			"read_drilling_evidence",
			"cite_drilling_evidence",
			"design_drilling_program",
			"estimate_well_costs",
			"assess_drilling_risks",
			"draft_drilling_packet",
		],
		"drilling:review": ["prepare_review", "get_review_status"],
		"drilling:record": ["record_drilling_packet"],
	},
	load: loadDrillingBinding,
	create: (options) => new DrillingServer(options),
});
