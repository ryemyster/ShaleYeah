import { SourceAccessError, type SourcePrincipal } from "@shaleyeah/connectors";
import {
	createEmployeeToolAnswer,
	employeeQueryTool,
	employeeReviewTools,
	exactRefSchema,
	type MCPExecutionContext,
	type ServerTemplate,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { findingSchema, GeologyError, type GeologyService } from "./geology-service.js";
import { type ReviewWorkflow, reviewCandidateSchema } from "./review-workflow.js";
import { LASInputError } from "./tools/las-parse.js";

export interface GeologyEmployeeOptions {
	service?: GeologyService;
	reviewWorkflow?: ReviewWorkflow;
	/** Who runs a local stdio server. Over HTTP it is always the caller who signed in. */
	localPrincipal?: SourcePrincipal;
}

/** Confirm sources, write the work and take it to review. Nobody can approve here. */
export function geologyEmployeeTools(options: GeologyEmployeeOptions): ServerTemplate["tools"] {
	const { service } = options;
	if (!service) return [];
	const answer = createEmployeeToolAnswer({
		refuse: (code) => new GeologyError(code),
		safe: [GeologyError, SourceAccessError, LASInputError],
	});
	const who = (context?: MCPExecutionContext) => {
		const principal = context?.principal ?? options.localPrincipal;
		if (!principal) throw new GeologyError("access_denied");
		return principal;
	};
	const workflow = () => {
		if (!options.reviewWorkflow) throw new GeologyError("review_unavailable");
		return options.reviewWorkflow;
	};
	const tool = employeeQueryTool({ answer, who });
	return [
		tool(
			"get_context_source_metadata",
			"Check the current rights to one exact source of the task and return its record without its content.",
			z.object({ sourceRef: exactRefSchema, operation: z.enum(["read", "export"]).default("read") }).strict(),
			({ sourceRef, operation }, who, signal) => service.sourceMetadata(sourceRef, operation, who, signal),
		),
		tool(
			"draft_finding",
			"Write the work for a reviewer from a finding in the caller's own words. Geowiz adds the evidence, what it measured in the source and what the source cannot show. It checks none of the words and approves nothing.",
			z.object({ taskRef: exactRefSchema, finding: findingSchema, revision: exactRefSchema.shape.revision }).strict(),
			({ taskRef, finding, revision }, who, signal) => service.draft(taskRef, finding, revision, who, signal),
		),
		...employeeReviewTools({
			answer,
			who,
			workflow,
			candidate: reviewCandidateSchema,
			subject: "finding",
			save: {
				name: "save_finding",
				description:
					"Save one exact approved private finding. Needs the current grant of the review; a confirmation in a chat is none. The same request again returns the recorded outcome.",
			},
		}),
	];
}
