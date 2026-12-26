/** Build and test the Economist and this server without the rest of the repository. */
import { checkExtraction } from "../../../scripts/employee-extraction.mjs";

await checkExtraction({
	unit: "economist",
	server: "econobot",
	agent: "economist",
	runtime: "EconomistRuntime",
	serverClass: "EconobotServer",
	service: "cash-flow",
	prefix: "ECONOMIST",
	label: "Economist",
});
