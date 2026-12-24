import { createConnectorRuntime, jsonFormat, operatorFileTransport } from "@shaleyeah/connectors";
import { type LocalRole, localBindingFields, openLocalBinding } from "@shaleyeah/sdk";
import { z } from "zod";
import { parseTitleReviewPolicy, TitleReviewWorkflow } from "./review-workflow.js";
import { titleRefSchema } from "./title-packet.js";
import { TitlePacketService, TitleServiceError } from "./title-service.js";

const schema = z
	.object({
		...localBindingFields,
		version: z.literal("0.2.0"),
		examinationSourceRef: titleRefSchema,
		policySourceRef: titleRefSchema,
		corpusSourceRef: titleRefSchema,
	})
	.strict();

const role: LocalRole<z.infer<typeof schema>> = {
	producer: { id: "title", version: "0.1.0" },
	settings: schema,
	mayChange: ["examinationSourceRef", "policySourceRef", "corpusSourceRef"],
	accepts: ({ sources }) => sources.length === 3 && sources.every((source) => source.format === "json"),
	readScope: "title:read",
	humanScope: "title:human-review",
	parsePolicy: parseTitleReviewPolicy,
	refuse: (code) => new TitleServiceError(code),
};

export async function loadTitleBinding(file: string, options: { clock?: () => Date } = {}) {
	const { clock } = options;
	const local = await openLocalBinding(file, role, clock);
	const { settings, contentGuard } = local;
	const service = new TitlePacketService({
		current: async () => {
			const value = await local.current();
			const { task, examinationSourceRef, policySourceRef, corpusSourceRef } = value;
			const authorityRevision = local.authorityRevision(value);
			return { task, examinationSourceRef, policySourceRef, corpusSourceRef, authorityRevision };
		},
		fetchSource: local.fetchFrom((connector, access) =>
			createConnectorRuntime(connector, { ...access, transports: [operatorFileTransport], formats: [jsonFormat] }),
		),
		contentGuard,
		maxSourceAgeSeconds: settings.maxSourceAgeSeconds,
		clock,
	});
	return local.serve(service, (directory, review) => new TitleReviewWorkflow(directory, { ...review, service }));
}
