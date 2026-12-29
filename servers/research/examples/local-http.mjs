import { serveLocalHttp } from "@shaleyeah/sdk";
import { loadResearchBinding } from "../dist/configuration.js";
import { ResearchServer } from "../dist/index.js";

await serveLocalHttp({
	name: "Research",
	settings: "RESEARCH",
	configFile: "researchConfigFile",
	access: "access.research-analyst",
	connectionScope: "research:read",
	toolScopes: {
		"research:read": [
			"read_research_inputs",
			"read_research_source",
			"get_context_source_metadata",
			"read_research_evidence",
			"cite_research_evidence",
			"check_research_coverage",
			"draft_research_packet",
		],
		"research:review": ["prepare_review", "get_review_status"],
		"research:record": ["record_research_packet"],
	},
	load: loadResearchBinding,
	create: (options) => new ResearchServer(options),
});
