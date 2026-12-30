/** Build and test the Research Analyst and this server without the rest of the repository. */
import { checkExtraction } from "../../../scripts/employee-extraction.mjs";

await checkExtraction({
	unit: "research",
	server: "research",
	agent: "research-analyst",
	runtime: "ResearchAnalystRuntime",
	serverClass: "ResearchServer",
	service: "research-service",
	prefix: "RESEARCH",
	label: "Research Analyst",
});
