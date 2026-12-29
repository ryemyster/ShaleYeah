/** Build and test the Drilling Engineer and this server without the rest of the repository. */
import { checkExtraction } from "../../../scripts/employee-extraction.mjs";

await checkExtraction({
	unit: "drilling",
	server: "drilling",
	agent: "drilling-engineer",
	runtime: "DrillingEngineerRuntime",
	serverClass: "DrillingServer",
	service: "drilling-service",
	prefix: "DRILLING",
	label: "Drilling Engineer",
});
