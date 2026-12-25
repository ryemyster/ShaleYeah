import { serveLocalHttp } from "@shaleyeah/sdk";
import { loadTitleBinding } from "../dist/configuration.js";
import { TitleServer } from "../dist/index.js";

await serveLocalHttp({
	name: "Title",
	settings: "TITLE",
	configFile: "titleConfigFile",
	access: "access.title-analyst",
	connectionScope: "title:read",
	toolScopes: {
		"title:read": [
			"read_title_inputs",
			"read_title_source",
			"get_context_source_metadata",
			"read_title_instrument",
			"cite_title_instrument",
			"examine_ownership",
			"trace_chain_of_title",
			"check_burdens",
			"analyze_lease",
			"draft_title_packet",
		],
		"title:review": ["prepare_review", "get_review_status"],
		"title:record": ["record_title_packet"],
	},
	load: loadTitleBinding,
	create: (options) => new TitleServer(options),
});
