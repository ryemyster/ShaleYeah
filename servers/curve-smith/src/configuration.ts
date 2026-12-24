import { createConnectorRuntime, jsonFormat, operatorFileTransport } from "@shaleyeah/connectors";
import { type LocalRole, localBindingFields, openLocalBinding } from "@shaleyeah/sdk";
import { z } from "zod";
import { forecastRefSchema, MAX_OBSERVATION_AGE_SECONDS, ProductionForecastService } from "./forecast-service.js";
import { ProductionForecastError } from "./production-error.js";
import { ProductionForecastWorkflow, parseForecastReviewPolicy } from "./review-workflow.js";

const schema = z
	.object({
		...localBindingFields,
		version: z.literal("0.2.0"),
		historySourceRef: forecastRefSchema,
		basisSourceRef: forecastRefSchema,
		assumptionsSourceRef: forecastRefSchema,
		maxObservationAgeSeconds: z.number().int().min(1).max(MAX_OBSERVATION_AGE_SECONDS),
	})
	.strict();

const role: LocalRole<z.infer<typeof schema>> = {
	producer: { id: "curve-smith", version: "0.1.0" },
	settings: schema,
	mayChange: ["historySourceRef", "basisSourceRef", "assumptionsSourceRef"],
	accepts: ({ sources }) => sources.length === 3 && sources.every((source) => source.format === "json"),
	readScope: "reservoir:read",
	humanScope: "reservoir:human-review",
	parsePolicy: parseForecastReviewPolicy,
	refuse: (code) => new ProductionForecastError(code),
};

export async function loadForecastBinding(file: string, options: { clock?: () => Date } = {}) {
	const { clock } = options;
	const local = await openLocalBinding(file, role, clock);
	const { settings, contentGuard } = local;
	const service = new ProductionForecastService({
		current: async () => {
			const value = await local.current();
			const { task, historySourceRef, basisSourceRef, assumptionsSourceRef } = value;
			const authorityRevision = local.authorityRevision(value);
			return { task, historySourceRef, basisSourceRef, assumptionsSourceRef, authorityRevision };
		},
		fetchSource: local.fetchFrom((connector, access) =>
			createConnectorRuntime(connector, { ...access, transports: [operatorFileTransport], formats: [jsonFormat] }),
		),
		contentGuard,
		maxObservationAgeSeconds: settings.maxObservationAgeSeconds,
		maxSourceAgeSeconds: settings.maxSourceAgeSeconds,
		clock,
	});
	return local.serve(service, (directory, review) => new ProductionForecastWorkflow(directory, { ...review, service }));
}
