import { createConnectorRuntime, csvFormat, jsonFormat, operatorFileTransport } from "@shaleyeah/connectors";
import { exactRefSchema, type LocalRole, localBindingFields, openLocalBinding } from "@shaleyeah/sdk";
import { z } from "zod";
import { DevelopmentPacketService, DevelopmentServiceError, references } from "./development-service.js";
import { DevelopmentReviewWorkflow, parseDevelopmentReviewPolicy } from "./review-workflow.js";

const schema = z
	.object({
		...localBindingFields,
		version: z.literal("0.2.0"),
		planSourceRef: exactRefSchema,
		corpusSourceRef: exactRefSchema,
		policySourceRef: exactRefSchema,
	})
	.strict();

const role: LocalRole<z.infer<typeof schema>> = {
	producer: { id: "development", version: "0.1.0" },
	settings: schema,
	mayChange: references,
	accepts: ({ sources }) => sources.length >= references.length,
	readScope: "development:read",
	humanScope: "development:human-review",
	parsePolicy: parseDevelopmentReviewPolicy,
	refuse: (code) => new DevelopmentServiceError(code),
};

/** The operator's documents and tables of public records, from the operator's own folder. */
const plugIns = { transports: [operatorFileTransport], formats: [jsonFormat, csvFormat] };

export async function loadDevelopmentBinding(file: string, options: { clock?: () => Date } = {}) {
	const { clock } = options;
	const local = await openLocalBinding(file, role, clock);
	const { settings, contentGuard } = local;
	const service = new DevelopmentPacketService({
		current: local.currentSources(references),
		fetchSource: local.fetchFrom((connector, access) => createConnectorRuntime(connector, { ...access, ...plugIns })),
		contentGuard,
		maxSourceAgeSeconds: settings.maxSourceAgeSeconds,
		clock,
	});
	return local.serve(service, (directory, review) => new DevelopmentReviewWorkflow(directory, { ...review, service }));
}
