import { createConnectorRuntime, csvFormat, jsonFormat, operatorFileTransport } from "@shaleyeah/connectors";
import { exactRefSchema, type LocalRole, localBindingFields, openLocalBinding } from "@shaleyeah/sdk";
import { z } from "zod";
import { QAError } from "./qa-error.js";
import { QAService, references } from "./qa-service.js";
import { QAResultStore } from "./qa-store.js";
import { parseQAReviewPolicy, QADispositionWorkflow } from "./review-workflow.js";

const schema = z
	.object({
		...localBindingFields,
		version: z.literal("0.2.0"),
		profileSourceRef: exactRefSchema,
		policySourceRef: exactRefSchema,
		/** How long a recorded result can be read again. */
		retentionSeconds: z.number().int().min(1).max(86_400).default(3600),
	})
	.strict();

const role: LocalRole<z.infer<typeof schema>> = {
	producer: { id: "qa", version: "0.1.0" },
	settings: schema,
	mayChange: references,
	readScope: "qa:read",
	humanScope: "qa:human-review",
	parsePolicy: parseQAReviewPolicy,
	refuse: (code) => new QAError(code),
};

/** The rules, the disposition policy and the data to check, from the operator's own folder. */
const plugIns = { transports: [operatorFileTransport], formats: [jsonFormat, csvFormat] };

export async function loadQABinding(file: string, options: { clock?: () => Date } = {}) {
	const { clock } = options;
	const local = await openLocalBinding(file, role, clock);
	const { settings, contentGuard } = local;
	const store = new QAResultStore(settings.directory, { clock });
	const service = new QAService({
		current: local.currentSources(references),
		fetchSource: local.fetchFrom((connector, access) => createConnectorRuntime(connector, { ...access, ...plugIns })),
		contentGuard,
		maxSourceAgeSeconds: settings.maxSourceAgeSeconds,
		retentionSeconds: settings.retentionSeconds,
		store,
		clock,
	});
	try {
		const bound = local.serve(
			service,
			(directory, review) => new QADispositionWorkflow(directory, { ...review, service }),
		);
		const close = () => {
			bound.close();
			store.close();
		};
		return { ...bound, close };
	} catch (error) {
		store.close();
		throw error;
	}
}
