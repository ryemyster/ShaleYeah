import { serveLocalHttp } from "@shaleyeah/sdk";
import { loadMarketBinding } from "../dist/configuration.js";
import { MarketServer } from "../dist/index.js";

await serveLocalHttp({
	name: "Market",
	settings: "MARKET",
	configFile: "marketConfigFile",
	access: "access.market-analyst",
	connectionScope: "market:read",
	toolScopes: {
		"market:read": [
			"read_market_inputs",
			"read_market_source",
			"get_context_source_metadata",
			"calculate_market_scenarios",
			"draft_market_scenario",
		],
		"market:review": ["prepare_review", "get_review_status"],
		"market:record": ["record_market_scenarios"],
	},
	load: loadMarketBinding,
	create: (options) => new MarketServer(options),
});
