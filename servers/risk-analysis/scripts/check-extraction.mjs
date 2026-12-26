/** Build and test the Risk Analyst and this server without the rest of the repository. */
import { checkExtraction } from "../../../scripts/employee-extraction.mjs";

await checkExtraction({
	unit: "risk",
	server: "risk-analysis",
	agent: "risk-analyst",
	runtime: "RiskAnalystRuntime",
	serverClass: "RiskAnalysisServer",
	service: "risk-service",
	prefix: "RISK",
	label: "Risk Analyst",
});
