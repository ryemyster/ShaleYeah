import { createConnectorRuntime, operatorFileTransport, standardFormats, staticKeyAuth } from "@shaleyeah/connectors";
import { type LocalRole, localBindingFields, openLocalBinding } from "@shaleyeah/sdk";
import { z } from "zod";
import { EconomicScenarioWorkflow, parseEconomicReviewPolicy } from "./review-workflow.js";
import {
	EconomicScenarioError,
	EconomicScenarioService,
	economicRefSchema,
	scenarioDefinitionSchema,
} from "./scenario-service.js";

const schema = z
	.object({
		...localBindingFields,
		version: z.literal("0.1.0"),
		cashFlowSourceRef: economicRefSchema,
		scenarios: z.array(scenarioDefinitionSchema).min(1).max(100),
		maxPriceAgeSeconds: z.number().int().min(1).max(31536000),
	})
	.strict();

const role: LocalRole<z.infer<typeof schema>> = {
	producer: { id: "econobot", version: "0.1.0" },
	settings: schema,
	mayChange: ["cashFlowSourceRef", "scenarios"],
	readScope: "economics:read",
	humanScope: "economics:human-review",
	parsePolicy: parseEconomicReviewPolicy,
	refuse: (code) => new EconomicScenarioError(code),
};

export async function loadEconomicBinding(file: string, options: { clock?: () => Date } = {}) {
	const { clock } = options;
	const local = await openLocalBinding(file, role, clock);
	const { settings, contentGuard } = local;
	const service = new EconomicScenarioService({
		current: async () => {
			const value = await local.current();
			const { task, cashFlowSourceRef, scenarios } = value;
			return { task, cashFlowSourceRef, scenarios, authorityRevision: local.authorityRevision(value) };
		},
		fetchSource: local.fetchFrom((connector, access) =>
			createConnectorRuntime(connector, {
				...access,
				transports: [operatorFileTransport],
				authProviders: [staticKeyAuth],
				formats: standardFormats,
			}),
		),
		contentGuard,
		maxPriceAgeSeconds: settings.maxPriceAgeSeconds,
		maxSourceAgeSeconds: settings.maxSourceAgeSeconds,
		clock,
	});
	return local.serve(service, (directory, review) => new EconomicScenarioWorkflow(directory, { ...review, service }));
}
