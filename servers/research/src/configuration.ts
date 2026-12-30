import { createConnectorRuntime, jsonFormat, operatorFileTransport } from "@shaleyeah/connectors";
import { exactRefSchema, type LocalRole, localBindingFields, openLocalBinding } from "@shaleyeah/sdk";
import { z } from "zod";
import { ResearchPacketService, ResearchServiceError, references } from "./research-service.js";
import { parseResearchReviewPolicy, ResearchReviewWorkflow } from "./review-workflow.js";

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
	producer: { id: "research", version: "0.1.0" },
	settings: schema,
	mayChange: references,
	accepts: ({ sources }) =>
		sources.length >= references.length && sources.every((source) => "format" in source && source.format === "json"),
	readScope: "research:read",
	humanScope: "research:human-review",
	parsePolicy: parseResearchReviewPolicy,
	refuse: (code) => new ResearchServiceError(code),
};

/** The operator's own folder. It also holds the published documents that the import wrote. */
const plugIns = { transports: [operatorFileTransport], formats: [jsonFormat] };

export async function loadResearchBinding(file: string, options: { clock?: () => Date } = {}) {
	const { clock } = options;
	const local = await openLocalBinding(file, role, clock);
	const { settings, contentGuard } = local;
	const service = new ResearchPacketService({
		current: local.currentSources(references),
		fetchSource: local.fetchFrom((connector, access) => createConnectorRuntime(connector, { ...access, ...plugIns })),
		contentGuard,
		maxSourceAgeSeconds: settings.maxSourceAgeSeconds,
		clock,
	});
	return local.serve(service, (directory, review) => new ResearchReviewWorkflow(directory, { ...review, service }));
}
