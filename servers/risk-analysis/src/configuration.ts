import { createConnectorRuntime, csvFormat, jsonFormat, operatorFileTransport } from "@shaleyeah/connectors";
import { exactRefSchema, type LocalRole, localBindingFields, openLocalBinding } from "@shaleyeah/sdk";
import { z } from "zod";
import { parseRiskReviewPolicy, RiskReviewWorkflow } from "./review-workflow.js";
import { RiskAssessmentError, RiskAssessmentService, references } from "./risk-service.js";

const schema = z
	.object({
		...localBindingFields,
		version: z.literal("0.2.0"),
		registerSourceRef: exactRefSchema,
		policySourceRef: exactRefSchema,
		scenariosSourceRef: exactRefSchema,
	})
	.strict();

const role: LocalRole<z.infer<typeof schema>> = {
	producer: { id: "risk-analysis", version: "0.1.0" },
	settings: schema,
	mayChange: references,
	accepts: ({ sources }) => sources.length >= 3,
	readScope: "risk:read",
	humanScope: "risk:human-review",
	parsePolicy: parseRiskReviewPolicy,
	refuse: (code) => new RiskAssessmentError(code),
};

export async function loadRiskBinding(file: string, options: { clock?: () => Date } = {}) {
	const { clock } = options;
	const local = await openLocalBinding(file, role, clock);
	const { settings, contentGuard } = local;
	const service = new RiskAssessmentService({
		current: local.currentSources(references),
		fetchSource: local.fetchFrom((connector, access) =>
			createConnectorRuntime(connector, {
				...access,
				transports: [operatorFileTransport],
				formats: [jsonFormat, csvFormat],
			}),
		),
		contentGuard,
		maxSourceAgeSeconds: settings.maxSourceAgeSeconds,
		clock,
	});
	return local.serve(service, (directory, review) => new RiskReviewWorkflow(directory, { ...review, service }));
}
