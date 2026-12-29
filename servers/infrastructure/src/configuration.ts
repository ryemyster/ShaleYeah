import { createConnectorRuntime, csvFormat, jsonFormat, operatorFileTransport } from "@shaleyeah/connectors";
import { exactRefSchema, type LocalRole, localBindingFields, openLocalBinding } from "@shaleyeah/sdk";
import { z } from "zod";
import { InfrastructurePacketService, InfrastructureServiceError, references } from "./infrastructure-service.js";
import { InfrastructureReviewWorkflow, parseInfrastructureReviewPolicy } from "./review-workflow.js";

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
	producer: { id: "infrastructure", version: "0.1.0" },
	settings: schema,
	mayChange: references,
	accepts: ({ sources }) => sources.length >= references.length,
	readScope: "infrastructure:read",
	humanScope: "infrastructure:human-review",
	parsePolicy: parseInfrastructureReviewPolicy,
	refuse: (code) => new InfrastructureServiceError(code),
};

/** The operator's documents and tables of public records, from the operator's own folder. */
const plugIns = { transports: [operatorFileTransport], formats: [jsonFormat, csvFormat] };

export async function loadInfrastructureBinding(file: string, options: { clock?: () => Date } = {}) {
	const { clock } = options;
	const local = await openLocalBinding(file, role, clock);
	const { settings, contentGuard } = local;
	const service = new InfrastructurePacketService({
		current: local.currentSources(references),
		fetchSource: local.fetchFrom((connector, access) => createConnectorRuntime(connector, { ...access, ...plugIns })),
		contentGuard,
		maxSourceAgeSeconds: settings.maxSourceAgeSeconds,
		clock,
	});
	return local.serve(
		service,
		(directory, review) => new InfrastructureReviewWorkflow(directory, { ...review, service }),
	);
}
