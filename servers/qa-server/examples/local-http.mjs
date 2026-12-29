import { serveLocalHttp } from "@shaleyeah/sdk";
import { loadQABinding } from "../dist/configuration.js";
import { QAServer } from "../dist/index.js";

await serveLocalHttp({
	name: "QA",
	settings: "QA",
	configFile: "qaConfigFile",
	access: "access.quality-assurance",
	connectionScope: "qa:read",
	toolScopes: {
		"qa:read": [
			"read_quality_inputs",
			"read_quality_source",
			"get_context_source_metadata",
			"generate_quality_report",
			"run_quality_tests",
			"draft_disposition",
		],
		"qa:review": ["prepare_review", "get_review_status"],
		"qa:record": ["record_disposition"],
	},
	load: loadQABinding,
	create: (options) => new QAServer(options),
});
