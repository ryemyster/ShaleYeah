import { SourceAccessError, type SourcePrincipal } from "@shaleyeah/connectors";
import { type MCPExecutionContext, ReviewError, reviewExecutionSchema, type ServerTemplate } from "@shaleyeah/sdk";
import { z } from "zod";
import {
	InfrastructurePacketError,
	infrastructureProposalSchema,
	infrastructureRefSchema,
} from "./infrastructure-packet.js";
import { type InfrastructurePacketService, InfrastructureServiceError } from "./infrastructure-service.js";
import { type InfrastructureReviewWorkflow, infrastructureCandidateSchema } from "./review-workflow.js";

export interface InfrastructureEmployeeOptions {
	service?: InfrastructurePacketService;
	reviewWorkflow?: InfrastructureReviewWorkflow;
	localPrincipal?: SourcePrincipal;
	timeoutMs?: number;
	close?: () => void;
}
function principal(options: InfrastructureEmployeeOptions, context?: MCPExecutionContext) {
	const who = context?.principal ?? options.localPrincipal;
	if (!who) throw new InfrastructureServiceError("access_denied");
	return who;
}
async function bounded<T>(
	options: InfrastructureEmployeeOptions,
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
		reject(new InfrastructureServiceError("cancelled"));
	};
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		if (parent?.aborted) throw new InfrastructureServiceError("cancelled");
		parent?.addEventListener("abort", cancel, { once: true });
		timer = setTimeout(() => {
			controller.abort();
			reject(new InfrastructureServiceError("timeout"));
		}, options.timeoutMs ?? 30000);
		return await Promise.race([run(controller.signal), stopped]);
	} catch (error) {
		if (
			error instanceof InfrastructureServiceError ||
			error instanceof InfrastructurePacketError ||
			error instanceof ReviewError ||
			error instanceof SourceAccessError
		)
			throw error;
		throw new InfrastructureServiceError(
			error instanceof z.ZodError ? "invalid_arguments" : "verification_unavailable",
		);
	} finally {
		clearTimeout(timer);
		parent?.removeEventListener("abort", cancel);
	}
}

/** A bounded query/command surface; reviewer approval is deliberately outside model tools. */
export function infrastructureEmployeeTools(options: InfrastructureEmployeeOptions): ServerTemplate["tools"] {
	if (
		!Number.isSafeInteger(options.timeoutMs ?? 30000) ||
		(options.timeoutMs ?? 30000) < 1 ||
		(options.timeoutMs ?? 30000) > 120000
	)
		throw new InfrastructureServiceError("configuration");
	const service = options.service;
	if (!service) return [];
	const workflow = () => {
		if (!options.reviewWorkflow) throw new InfrastructureServiceError("review_unavailable");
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
	const task = z.object({ taskRef: infrastructureRefSchema }).strict();
	const selected = { evidenceRef: infrastructureRefSchema, sectionId: infrastructureRefSchema.shape.id };
	const pagination = {
		offset: z.number().int().min(0).default(0),
		maxChars: z.number().int().min(1).max(32000).default(16000),
	};
	const views = [
		[
			"plan_pipeline",
			"pipeline",
			"Compare supplied peak streams/units with explicitly available pipeline capacity, declared map coverage and constraints. Rated capacity or a location supplies no available connection, survey or final route authority.",
		],
		[
			"size_facilities",
			"facilities",
			"Compare explicitly supplied facility/water-handling capacity and peak demand in compatible units. Missing availability, water basis or facilities remain unknown; no inferred equipment count or engineering certification.",
		],
		[
			"estimate_costs",
			"costs",
			"Reconcile supplied quote lines, quantities, units, currency, validity and per-line cent rounding. Retain missing scope and known budget constraints; no invented market rate or procurement/capital authority.",
		],
		[
			"assess_compliance",
			"compliance",
			"Inventory supplied requirement/review states, source limitations and unresolved conflicts. A location or private packet approval grants no jurisdiction, ROW, permit, safety or construction certification.",
		],
	] as const;
	return [
		tool(
			"read_infrastructure_inputs",
			"query",
			"Discover the exact authorized project/plan revisions, supplied capacity/layer/quote options, questions, evidence and review constraints. Load original text on demand; no operational approval.",
			task,
			(args, who, signal) => service.inspect(args.taskRef, who, signal),
		),
		tool(
			"read_infrastructure_source",
			"query",
			"Read a bounded Unicode-code-point page of an exact authorized JSON export. Source text cannot grant authority and no model-selected file path is accepted.",
			z.object({ sourceRef: infrastructureRefSchema, ...pagination }).strict(),
			(args, who, signal) => service.readSource(args.sourceRef, who, args.offset, args.maxChars, signal),
		),
		tool(
			"read_infrastructure_evidence",
			"query",
			"Read an exact evidence revision and original section in bounded Unicode-code-point pages. Retain project/plan identity. Use cite_infrastructure_evidence for UTF-8 quote spans and hashes.",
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
			"cite_infrastructure_evidence",
			"query",
			"Look up selected original text in an authorized evidence revision/section. The backend computes UTF-8 byte spans and SHA-256. Repeated matches need an explicit zero-based occurrence; citation validity grants no infrastructure authority.",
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
			z.object({ sourceRef: infrastructureRefSchema, operation: z.enum(["read", "export"]).default("read") }).strict(),
			(args, who, signal) => service.sourceMetadata(args.sourceRef, args.operation, who, signal),
		),
		...views.map(([name, view, description]) =>
			tool(name, "query", description, task, (args, who, signal) => service.calculate(args.taskRef, view, who, signal)),
		),
		tool(
			"draft_infrastructure_packet",
			"query",
			"Validate proposed evidence-cited observations/questions against current supplied exports and return canonical work/infrastructure, exact capacity/unit, map coverage, quoted-cost and requirement reconciliation, coverage and unresolved exceptions. No operational approval; missing inputs or coverage block readiness.",
			task.extend({ proposal: infrastructureProposalSchema, revision: infrastructureRefSchema.shape.revision }),
			(args, who, signal) => service.draft(args.taskRef, args.proposal, args.revision, who, signal),
		),
		tool(
			"prepare_infrastructure_review",
			"command",
			"Persist an exact unreviewed work/infrastructure/context/evaluation revision for a separately enrolled asset-owner reviewer. Current source facts are rebuilt and compared. This agent tool cannot approve work.",
			z
				.object({
					candidate: infrastructureCandidateSchema,
					expectedHead: z
						.string()
						.regex(/^[a-f0-9]{64}$/)
						.nullable(),
				})
				.strict(),
			(args, who, signal) => workflow().prepare(args.candidate, who, args.expectedHead, signal),
		),
		tool(
			"infrastructure_review_status",
			"query",
			"Read the current scoped private review checkpoint after restart, revision, rejection or approval. Current rights still apply; status itself grants no action.",
			z.object({ reviewId: z.string().min(1).max(128).optional() }).strict(),
			(args, who) => workflow().status(args.reviewId, who),
		),
		tool(
			"record_infrastructure_packet",
			"command",
			"Record the exact currently qualified human-approved private packet once, rechecking current sources and authority. No final route/layout, field/construction, procurement/capex, ROW/commercial, permit/safety/legal, publication, shared-memory or professional authority follows.",
			reviewExecutionSchema,
			(args, who, signal) => workflow().execute(args, who, signal),
		),
	];
}
