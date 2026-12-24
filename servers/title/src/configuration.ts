import { createConnectorRuntime, csvFormat, jsonFormat, operatorFileTransport } from "@shaleyeah/connectors";
import { type LocalRole, localBindingFields, openLocalBinding } from "@shaleyeah/sdk";
import { z } from "zod";
import { parseTitleReviewPolicy, TitleReviewWorkflow } from "./review-workflow.js";
import { titleRefSchema } from "./title-packet.js";
import { references, TitlePacketService, TitleServiceError } from "./title-service.js";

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
	mayChange: references,
	accepts: ({ sources }) => sources.length >= 3,
	readScope: "title:read",
	humanScope: "title:human-review",
	parsePolicy: parseTitleReviewPolicy,
	refuse: (code) => new TitleServiceError(code),
};

/** Documents and tables of public records, from the operator's own folder. */
const plugIns = { transports: [operatorFileTransport], formats: [jsonFormat, csvFormat] };

export async function loadTitleBinding(file: string, options: { clock?: () => Date } = {}) {
	const { clock } = options;
	const local = await openLocalBinding(file, role, clock);
	const { settings, contentGuard } = local;
	const service = new TitlePacketService({
		current: local.currentSources(references),
		fetchSource: local.fetchFrom((connector, access) => createConnectorRuntime(connector, { ...access, ...plugIns })),
		contentGuard,
		maxSourceAgeSeconds: settings.maxSourceAgeSeconds,
		clock,
	});
	return local.serve(service, (directory, review) => new TitleReviewWorkflow(directory, { ...review, service }));
}
