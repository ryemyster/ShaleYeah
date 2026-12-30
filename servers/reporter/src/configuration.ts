import { createConnectorRuntime, jsonFormat, operatorFileTransport } from "@shaleyeah/connectors";
import { exactRefSchema, type LocalRole, localBindingFields, openLocalBinding } from "@shaleyeah/sdk";
import { z } from "zod";
import { ReportError } from "./report.js";
import { ReportService, references } from "./report-service.js";
import { parseReportReviewPolicy, ReportReviewWorkflow } from "./review-workflow.js";

const schema = z
	.object({ ...localBindingFields, version: z.literal("0.2.0"), requirementsSourceRef: exactRefSchema })
	.strict();

const role: LocalRole<z.infer<typeof schema>> = {
	producer: { id: "reporter", version: "0.1.0" },
	settings: schema,
	mayChange: references,
	readScope: "reporter:read",
	humanScope: "reporter:human-review",
	parsePolicy: parseReportReviewPolicy,
	refuse: (code) => new ReportError(code),
};

/** The operator's own folder, with the files that reviewers of other employees shared. */
const plugIns = { transports: [operatorFileTransport], formats: [jsonFormat] };

export async function loadReporterBinding(file: string, options: { clock?: () => Date } = {}) {
	const { clock } = options;
	const local = await openLocalBinding(file, role, clock);
	const { settings, contentGuard } = local;
	const service = new ReportService({
		current: local.currentSources(references),
		fetchSource: local.fetchFrom((connector, access) => createConnectorRuntime(connector, { ...access, ...plugIns })),
		contentGuard,
		maxSourceAgeSeconds: settings.maxSourceAgeSeconds,
		clock,
	});
	return local.serve(service, (directory, review) => new ReportReviewWorkflow(directory, { ...review, service }));
}
