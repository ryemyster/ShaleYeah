import { createConnectorRuntime, jsonFormat, operatorFileTransport } from "@shaleyeah/connectors";
import { type LocalRole, localBindingFields, openLocalBinding } from "@shaleyeah/sdk";
import { z } from "zod";
import { legalRefSchema } from "./legal-memo.js";
import { LegalMemoService, LegalServiceError } from "./legal-service.js";
import { LegalReviewWorkflow, parseLegalReviewPolicy } from "./review-workflow.js";

const schema = z
	.object({
		...localBindingFields,
		version: z.literal("0.2.0"),
		matterSourceRef: legalRefSchema,
		policySourceRef: legalRefSchema,
		corpusSourceRef: legalRefSchema,
	})
	.strict();

const role: LocalRole<z.infer<typeof schema>> = {
	producer: { id: "legal", version: "0.1.0" },
	settings: schema,
	mayChange: ["matterSourceRef", "policySourceRef", "corpusSourceRef"],
	accepts: ({ sources }) => sources.length === 3 && sources.every((source) => source.format === "json"),
	readScope: "legal:read",
	humanScope: "legal:human-review",
	parsePolicy: parseLegalReviewPolicy,
	refuse: (code) => new LegalServiceError(code),
};

export async function loadLegalBinding(file: string, options: { clock?: () => Date } = {}) {
	const { clock } = options;
	const local = await openLocalBinding(file, role, clock);
	const { settings, contentGuard } = local;
	const service = new LegalMemoService({
		current: async () => {
			const value = await local.current();
			const { task, matterSourceRef, policySourceRef, corpusSourceRef } = value;
			const authorityRevision = local.authorityRevision(value);
			return { task, matterSourceRef, policySourceRef, corpusSourceRef, authorityRevision };
		},
		fetchSource: local.fetchFrom((connector, access) =>
			createConnectorRuntime(connector, { ...access, transports: [operatorFileTransport], formats: [jsonFormat] }),
		),
		contentGuard,
		maxSourceAgeSeconds: settings.maxSourceAgeSeconds,
		clock,
	});
	return local.serve(service, (directory, review) => new LegalReviewWorkflow(directory, { ...review, service }));
}
