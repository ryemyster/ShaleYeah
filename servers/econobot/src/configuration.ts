import { createConnectorRuntime, operatorFileTransport, standardFormats, staticKeyAuth } from "@shaleyeah/connectors";
import { exactRefSchema, type LocalRole, localBindingFields, openLocalBinding } from "@shaleyeah/sdk";
import { z } from "zod";
import { EconomicScenarioWorkflow, parseEconomicReviewPolicy } from "./review-workflow.js";
import {
	EconomicScenarioError,
	EconomicScenarioService,
	references,
	scenarioDefinitionSchema,
} from "./scenario-service.js";

const schema = z
	.object({
		...localBindingFields,
		version: z.literal("0.1.0"),
		cashFlowSourceRef: exactRefSchema,
		scenarios: z.array(scenarioDefinitionSchema).min(1).max(100),
		maxPriceAgeSeconds: z.number().int().min(1).max(31536000),
	})
	.strict();

const role: LocalRole<z.infer<typeof schema>> = {
	producer: { id: "econobot", version: "0.1.0" },
	settings: schema,
	mayChange: [...references, "scenarios"],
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
		current: local.currentSources([...references, "scenarios"]),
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
