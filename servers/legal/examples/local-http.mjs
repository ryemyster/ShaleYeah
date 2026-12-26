import { serveLocalHttp } from "@shaleyeah/sdk";
import { loadLegalBinding } from "../dist/configuration.js";
import { LegalServer } from "../dist/index.js";

await serveLocalHttp({
	name: "Legal",
	settings: "LEGAL",
	configFile: "legalConfigFile",
	access: "access.legal-analyst",
	connectionScope: "legal:read",
	toolScopes: {
		"legal:read": [
			"read_legal_inputs",
			"read_legal_source",
			"get_context_source_metadata",
			"read_legal_provision",
			"cite_legal_source",
			"compare_legal_sources",
			"draft_legal_memo",
		],
		"legal:review": ["prepare_review", "get_review_status"],
		"legal:record": ["record_legal_memo"],
	},
	load: loadLegalBinding,
	create: (options) => new LegalServer(options),
});
