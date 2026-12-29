/** Build and test the Investment Chair and this server without the rest of the repository. */
import { checkExtraction } from "../../../scripts/employee-extraction.mjs";

await checkExtraction({
	unit: "investment",
	server: "decision",
	agent: "investment-chair",
	runtime: "InvestmentChairRuntime",
	serverClass: "DecisionServer",
	service: "investment-service",
	prefix: "DECISION",
	label: "Investment Chair",
});
