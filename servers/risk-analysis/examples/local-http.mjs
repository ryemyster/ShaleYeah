import { serveLocalHttp } from "@shaleyeah/sdk";
import { loadRiskBinding } from "../dist/configuration.js";
import { RiskAnalysisServer } from "../dist/index.js";

await serveLocalHttp({
	name: "Risk Analysis",
	settings: "RISK_ANALYSIS",
	configFile: "riskConfigFile",
	access: "access.risk-analyst",
	connectionScope: "risk:read",
	toolScopes: {
		"risk:read": [
			"read_risk_inputs",
			"read_risk_source",
			"get_context_source_metadata",
			"calculate_risk",
			"compare_risk_scenarios",
		],
		"risk:assess": ["draft_risk", "record_risk_assessment"],
		"risk:review": ["prepare_review", "get_review_status"],
	},
	load: loadRiskBinding,
	create: (options) => new RiskAnalysisServer(options),
});
