/** Build and test the Quality Assurance employee and this server without the rest of the repository. */
import { checkExtraction } from "../../../scripts/employee-extraction.mjs";

await checkExtraction({
	unit: "qa",
	server: "qa-server",
	agent: "quality-assurance",
	runtime: "QualityAssuranceRuntime",
	serverClass: "QAServer",
	service: "qa-service",
	prefix: "QA",
	label: "Quality Assurance employee",
});
