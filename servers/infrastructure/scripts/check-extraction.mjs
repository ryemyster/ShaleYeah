/** Build and test the Infrastructure Planner and this server without the rest of the repository. */
import { checkExtraction } from "../../../scripts/employee-extraction.mjs";

await checkExtraction({
	unit: "infrastructure",
	server: "infrastructure",
	agent: "infrastructure-planner",
	runtime: "InfrastructurePlannerRuntime",
	serverClass: "InfrastructureServer",
	service: "infrastructure-service",
	prefix: "INFRASTRUCTURE",
	label: "Infrastructure Planner",
});
