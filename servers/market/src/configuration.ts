import { createConnectorRuntime, jsonFormat, operatorFileTransport } from "@shaleyeah/connectors";
import { exactRefSchema, type LocalRole, localBindingFields, openLocalBinding } from "@shaleyeah/sdk";
import { z } from "zod";
import { MAX_SOURCES, MarketScenarioService, MarketServiceError, references } from "./market-service.js";
import { MarketReviewWorkflow, parseMarketReviewPolicy } from "./review-workflow.js";

const schema = z
	.object({
		...localBindingFields,
		version: z.literal("0.2.0"),
		mandateSourceRef: exactRefSchema,
		seriesSourceRef: exactRefSchema,
		assumptionsSourceRef: exactRefSchema,
	})
	.strict();
type Settings = z.infer<typeof schema>;

const role: LocalRole<Settings> = {
	producer: { id: "market", version: "0.1.0" },
	settings: schema,
	mayChange: references,
	accepts: ({ sources }) =>
		sources.length >= references.length &&
		sources.length <= MAX_SOURCES &&
		sources.every((source) => source.format === "json"),
	readScope: "market:read",
	humanScope: "market:human-review",
	parsePolicy: parseMarketReviewPolicy,
	refuse: (code) => new MarketServiceError(code),
};

export async function loadMarketBinding(file: string, options: { clock?: () => Date } = {}) {
	const { clock } = options;
	const local = await openLocalBinding(file, role, clock);
	const service = new MarketScenarioService({
		current: local.currentSources(references),
		fetchSource: local.fetchFrom((connector, access) =>
			createConnectorRuntime(connector, { ...access, transports: [operatorFileTransport], formats: [jsonFormat] }),
		),
		contentGuard: local.contentGuard,
		maxSourceAgeSeconds: local.settings.maxSourceAgeSeconds,
		clock,
	});
	return local.serve(service, (directory, review) => new MarketReviewWorkflow(directory, { ...review, service }));
}
