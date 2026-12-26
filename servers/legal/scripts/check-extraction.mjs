/** Build and test the Legal Analyst and this server without the rest of the repository. */
import { checkExtraction } from "../../../scripts/employee-extraction.mjs";

await checkExtraction({
	unit: "legal",
	server: "legal",
	agent: "legal-analyst",
	runtime: "LegalAnalystRuntime",
	serverClass: "LegalServer",
	service: "legal-service",
	prefix: "LEGAL",
	label: "Legal Analyst",
});
