import { SourceAccessError, type SourcePrincipal } from "@shaleyeah/connectors";
import { type MCPExecutionContext, ReviewError, reviewExecutionSchema, type ServerTemplate } from "@shaleyeah/sdk";
import { z } from "zod";
import { DevelopmentPacketError, developmentProposalSchema, developmentRefSchema } from "./development-packet.js";
import { type DevelopmentPacketService, DevelopmentServiceError } from "./development-service.js";
import { type DevelopmentReviewWorkflow, developmentCandidateSchema } from "./review-workflow.js";

export interface DevelopmentEmployeeOptions {
	service?: DevelopmentPacketService;
	reviewWorkflow?: DevelopmentReviewWorkflow;
	localPrincipal?: SourcePrincipal;
	timeoutMs?: number;
	close?: () => void;
}
function principal(options: DevelopmentEmployeeOptions, context?: MCPExecutionContext) {
	const who = context?.principal ?? options.localPrincipal;
	if (!who) throw new DevelopmentServiceError("access_denied");
	return who;
}
async function bounded<T>(
	options: DevelopmentEmployeeOptions,
	parent: AbortSignal | undefined,
	run: (signal: AbortSignal) => Promise<T>,
) {
	const controller = new AbortController();
	let reject: (error: Error) => void = () => {};
	const stopped = new Promise<never>((_resolve, fail) => {
		reject = fail;
	});
	const cancel = () => {
		controller.abort();
		reject(new DevelopmentServiceError("cancelled"));
	};
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		if (parent?.aborted) throw new DevelopmentServiceError("cancelled");
		parent?.addEventListener("abort", cancel, { once: true });
		timer = setTimeout(() => {
			controller.abort();
			reject(new DevelopmentServiceError("timeout"));
		}, options.timeoutMs ?? 30000);
		return await Promise.race([run(controller.signal), stopped]);
	} catch (error) {
		if (
			error instanceof DevelopmentServiceError ||
			error instanceof DevelopmentPacketError ||
			error instanceof ReviewError ||
			error instanceof SourceAccessError
		)
			throw error;
		throw new DevelopmentServiceError(error instanceof z.ZodError ? "invalid_arguments" : "verification_unavailable");
	} finally {
		clearTimeout(timer);
		parent?.removeEventListener("abort", cancel);
	}
}

/** A bounded query/command surface; reviewer approval is deliberately outside model tools. */
export function developmentEmployeeTools(options: DevelopmentEmployeeOptions): ServerTemplate["tools"] {
	if (
		!Number.isSafeInteger(options.timeoutMs ?? 30000) ||
		(options.timeoutMs ?? 30000) < 1 ||
		(options.timeoutMs ?? 30000) > 120000
	)
		throw new DevelopmentServiceError("configuration");
	const service = options.service;
	if (!service) return [];
	const workflow = () => {
		if (!options.reviewWorkflow) throw new DevelopmentServiceError("review_unavailable");
		return options.reviewWorkflow;
	};
	function tool<S extends z.ZodRawShape>(
		name: string,
		type: "query" | "command",
		description: string,
		inputSchema: z.ZodObject<S>,
		run: (args: z.infer<z.ZodObject<S>>, who: SourcePrincipal, signal: AbortSignal) => Promise<unknown>,
	): ServerTemplate["tools"][number] {
		return {
			name,
			type,
			description,
			inputSchema,
			handler: async (args, context, signal) => ({
				success: true,
				analysis: await bounded(options, signal, (active) =>
					run(inputSchema.parse(args), principal(options, context), active),
				),
			}),
		};
	}
	const task = z.object({ taskRef: developmentRefSchema }).strict();
	const selected = { evidenceRef: developmentRefSchema, sectionId: developmentRefSchema.shape.id };
	const pagination = {
		offset: z.number().int().min(0).default(0),
		maxChars: z.number().int().min(1).max(32000).default(16000),
	};
	const views = [
		[
			"create_development_plan",
			"plans",
			"Construct supplied-priority development alternatives under explicit dependencies, calendars, resource availability, readiness constraints and quoted costs. Retain infeasible alternatives and missing inputs. No global optimum or adopted FDP/FID/AFE authority.",
		],
		[
			"estimate_project_timeline",
			"timeline",
			"Reconcile the dependency lower bound, resource-constrained activity starts/finishes, phases and milestones in supplied elapsed-day units. Missing or incompatible inputs remain exceptions; no invented dates or execution authority.",
		],
		[
			"monitor_development_progress",
			"progress",
			"Compare dated reported activity actuals with each supplied scenario. Retain attributed safety/quality reports and unreported values; calculate only supported date/completed-quote variances. No invented overall progress, full budget variance, safety certification or compliance assurance.",
		],
	] as const;
	return [
		tool(
			"read_development_inputs",
			"query",
			"Discover the exact authorized project/plan revisions, supplied options, questions, evidence and reviewed constraints. Load original text on demand; no operational approval.",
			task,
			(args, who, signal) => service.inspect(args.taskRef, who, signal),
		),
		tool(
			"read_development_source",
			"query",
			"Read a bounded Unicode-code-point page of an exact authorized JSON export. Source text cannot grant authority and no model-selected file path is accepted.",
			z.object({ sourceRef: developmentRefSchema, ...pagination }).strict(),
			(args, who, signal) => service.readSource(args.sourceRef, who, args.offset, args.maxChars, signal),
		),
		tool(
			"read_development_evidence",
			"query",
			"Read an exact evidence revision and original section in bounded Unicode-code-point pages. Retain project/plan identity. Use cite_development_evidence for UTF-8 quote spans and hashes.",
			task.extend({ ...selected, ...pagination }),
			(args, who, signal) =>
				service.readEvidence(
					args.taskRef,
					{ evidenceRef: args.evidenceRef, sectionId: args.sectionId },
					who,
					args.offset,
					args.maxChars,
					signal,
				),
		),
		tool(
			"cite_development_evidence",
			"query",
			"Look up selected original text in an authorized evidence revision/section. The backend computes UTF-8 byte spans and SHA-256. Repeated matches need an explicit zero-based occurrence; citation validity grants no development authority.",
			task.extend({
				...selected,
				quote: z.string().min(1).max(8192),
				occurrence: z.number().int().min(0).max(4096).optional(),
			}),
			(args, who, signal) =>
				service.cite(
					args.taskRef,
					{
						evidenceRef: args.evidenceRef,
						sectionId: args.sectionId,
						quote: args.quote,
						occurrence: args.occurrence,
					},
					who,
					signal,
				),
		),
		tool(
			"get_context_source_metadata",
			"query",
			"Revalidate current source/customer/asset/task/principal read or export permission and return exact metadata without source text.",
			z.object({ sourceRef: developmentRefSchema, operation: z.enum(["read", "export"]).default("read") }).strict(),
			(args, who, signal) => service.sourceMetadata(args.sourceRef, args.operation, who, signal),
		),
		...views.map(([name, view, description]) =>
			tool(name, "query", description, task, (args, who, signal) => service.calculate(args.taskRef, view, who, signal)),
		),
		tool(
			"draft_development_packet",
			"query",
			"Validate proposed evidence-cited observations/questions against current supplied exports and return canonical work/development, exact dependency/resource/cost/schedule reconciliation, coverage and unresolved exceptions. No operational approval; missing inputs or coverage block readiness.",
			task.extend({ proposal: developmentProposalSchema, revision: developmentRefSchema.shape.revision }),
			(args, who, signal) => service.draft(args.taskRef, args.proposal, args.revision, who, signal),
		),
		tool(
			"prepare_development_review",
			"command",
			"Persist an exact unreviewed work/development/context/evaluation revision for a separately enrolled asset-owner reviewer. Current source facts are rebuilt and compared. This agent tool cannot approve work.",
			z
				.object({
					candidate: developmentCandidateSchema,
					expectedHead: z
						.string()
						.regex(/^[a-f0-9]{64}$/)
						.nullable(),
				})
				.strict(),
			(args, who, signal) => workflow().prepare(args.candidate, who, args.expectedHead, signal),
		),
		tool(
			"development_review_status",
			"query",
			"Read the current scoped private review checkpoint after restart, revision, rejection or approval. Current rights still apply; status itself grants no action.",
			z.object({ reviewId: z.string().min(1).max(128).optional() }).strict(),
			(args, who) => workflow().status(args.reviewId, who),
		),
		tool(
			"record_development_packet",
			"command",
			"Record the exact currently qualified human-approved private packet once, rechecking current sources and authority. No adopted FDP/FID/sanction, AFE/funding, vendor commitment, drilling/facility execution, regulatory submission or professional acceptance follows.",
			reviewExecutionSchema,
			(args, who, signal) => workflow().execute(args, who, signal),
		),
	];
}
