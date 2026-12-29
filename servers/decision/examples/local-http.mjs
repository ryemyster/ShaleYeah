import { serveLocalHttp } from "@shaleyeah/sdk";
import { loadInvestmentBinding } from "../dist/configuration.js";
import { DecisionServer } from "../dist/index.js";

await serveLocalHttp({
	name: "Decision",
	settings: "DECISION",
	configFile: "decisionConfigFile",
	access: "access.investment-chair",
	connectionScope: "investment:read",
	toolScopes: {
		"investment:read": [
			"read_investment_inputs",
			"read_investment_source",
			"get_context_source_metadata",
			"read_investment_evidence",
			"cite_investment_evidence",
			"make_investment_decision",
			"calculate_bid_strategy",
			"analyze_portfolio_fit",
			"draft_investment_packet",
		],
		"investment:review": ["prepare_review", "get_review_status"],
		"investment:record": ["record_investment_packet"],
	},
	load: loadInvestmentBinding,
	create: (options) => new DecisionServer(options),
});
