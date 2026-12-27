/** Build and test the Development Planner and this server without the rest of the repository. */
import { checkExtraction } from "../../../scripts/employee-extraction.mjs";

await checkExtraction({
	unit: "development",
	server: "development",
	agent: "development-planner",
	runtime: "DevelopmentPlannerRuntime",
	serverClass: "DevelopmentServer",
	service: "development-service",
	prefix: "DEVELOPMENT",
	label: "Development Planner",
});
