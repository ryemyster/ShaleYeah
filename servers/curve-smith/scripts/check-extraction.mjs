/** Build and test the Reservoir Engineer and this server without the rest of the repository. */
import { checkExtraction } from "../../../scripts/employee-extraction.mjs";

await checkExtraction({
	unit: "reservoir",
	server: "curve-smith",
	agent: "reservoir-engineer",
	runtime: "ReservoirEngineerRuntime",
	serverClass: "CurveSmithServer",
	service: "forecast-service",
	prefix: "RESERVOIR",
	label: "Reservoir Engineer",
});
