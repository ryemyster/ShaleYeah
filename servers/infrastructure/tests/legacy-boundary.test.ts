import assert from "node:assert/strict";
import { test } from "node:test";
import * as infrastructure from "../src/index.js";

test("source-free location and well-count interpretations are retired", () => {
	for (const name of [
		"deriveDefaultInfrastructureInterpretation",
		"synthesizeInfrastructureAnalysisWithLLM",
		"derivePipelinePlan",
		"deriveFacilitySizing",
		"deriveInfrastructureCostEstimate",
		"deriveComplianceAssessment",
	])
		assert.equal(name in infrastructure, false, `Unsupported source-free public path remains: ${name}`);
});
