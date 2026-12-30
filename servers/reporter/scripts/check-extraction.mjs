/** Build and test the Reporter and this server without the rest of the repository. */
import { checkExtraction } from "../../../scripts/employee-extraction.mjs";

await checkExtraction({
	unit: "reporter",
	server: "reporter",
	agent: "reporter-agent",
	runtime: "ReporterRuntime",
	serverClass: "ReporterServer",
	service: "report-service",
	prefix: "REPORTER",
	label: "Reporter",
});
