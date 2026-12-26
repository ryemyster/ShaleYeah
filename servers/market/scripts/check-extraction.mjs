/** Build and test the Market Analyst and this server without the rest of the repository. */
import { checkExtraction } from "../../../scripts/employee-extraction.mjs";

await checkExtraction({
	unit: "market",
	server: "market",
	agent: "market-analyst",
	runtime: "MarketAnalystRuntime",
	serverClass: "MarketServer",
	service: "market-service",
	prefix: "MARKET",
	label: "Market Analyst",
});
