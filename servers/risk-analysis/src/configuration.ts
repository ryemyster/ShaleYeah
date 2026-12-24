import { createConnectorRuntime, jsonFormat, operatorFileTransport } from "@shaleyeah/connectors";
import { type LocalRole, localBindingFields, openLocalBinding } from "@shaleyeah/sdk";
import { z } from "zod";
import { parseRiskReviewPolicy, RiskReviewWorkflow } from "./review-workflow.js";
import { RiskAssessmentError, RiskAssessmentService, riskRefSchema } from "./risk-service.js";

const schema = z
	.object({
		...localBindingFields,
		version: z.literal("0.2.0"),
		registerSourceRef: riskRefSchema,
		policySourceRef: riskRefSchema,
		scenariosSourceRef: riskRefSchema,
	})
	.strict();

const role: LocalRole<z.infer<typeof schema>> = {
	producer: { id: "risk-analysis", version: "0.1.0" },
	settings: schema,
	mayChange: ["registerSourceRef", "policySourceRef", "scenariosSourceRef"],
	accepts: ({ sources }) => sources.length === 3 && sources.every((source) => source.format === "json"),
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
		current: async () => {
			const value = await local.current();
			const { task, registerSourceRef, policySourceRef, scenariosSourceRef } = value;
			const authorityRevision = local.authorityRevision(value);
			return { task, registerSourceRef, policySourceRef, scenariosSourceRef, authorityRevision };
		},
		fetchSource: local.fetchFrom((connector, access) =>
			createConnectorRuntime(connector, { ...access, transports: [operatorFileTransport], formats: [jsonFormat] }),
		),
		contentGuard,
		maxSourceAgeSeconds: settings.maxSourceAgeSeconds,
		clock,
	});
	return local.serve(service, (directory, review) => new RiskReviewWorkflow(directory, { ...review, service }));
}
