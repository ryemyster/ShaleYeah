import { serveLocalHttp } from "@shaleyeah/sdk";
import { loadReporterBinding } from "../dist/configuration.js";
import { ReporterServer } from "../dist/index.js";

await serveLocalHttp({
	name: "Reporter",
	settings: "REPORTER",
	configFile: "reporterConfigFile",
	access: "access.reporter",
	connectionScope: "reporter:read",
	toolScopes: {
		"reporter:read": [
			"read_report_inputs",
			"read_report_source",
			"get_context_source_metadata",
			"read_reviewed_work",
			"check_report_sources",
			"draft_report",
		],
		"reporter:review": ["prepare_review", "get_review_status"],
		"reporter:release": ["release_report"],
	},
	load: loadReporterBinding,
	create: (options) => new ReporterServer(options),
});
