/** Build and test the Title Analyst and this server without the rest of the repository. */
import { checkExtraction } from "../../../scripts/employee-extraction.mjs";

await checkExtraction({
	unit: "title",
	server: "title",
	agent: "title-analyst",
	runtime: "TitleAnalystRuntime",
	serverClass: "TitleServer",
	service: "title-service",
	prefix: "TITLE",
	label: "Title Analyst",
});
