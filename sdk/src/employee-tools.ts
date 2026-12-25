/** The tools that every employee's server offers in the same way, and how a tool answers: within a time
 * limit, stopped together with the request, and with a safe reason when it refuses. */
import { z } from "zod";
import {
	type EmployeeReviewWorkflow,
	ReviewError,
	type ReviewPrincipal,
	reviewExecutionSchema,
} from "./employee-review.js";
import type { MCPExecutionContext } from "./mcp-http-access.js";
import type { ServerTemplate } from "./server-factory.js";

interface CodedError extends Error {
	code: string;
}
export interface EmployeeToolRole {
	/** 30 seconds unless the host chose another limit, up to two minutes. */
	timeoutMs?: number;
	/** The role's own refusal. */
	refuse: (code: string) => CodedError;
	/** Refusals whose code is safe to show, besides those of a review. Anything else becomes
	 * `verification_unavailable`, because its text could hold a path or a value. */
	safe: readonly (new (
		code: never,
	) => CodedError)[];
}
const DENIED = new Set(["access_denied", "authority_denied", "source_use_denied", "scope_mismatch"]);
const TEMPORARY = new Set(["source_unavailable", "timeout", "verification_unavailable"]);
const errorType = (code: string) =>
	DENIED.has(code) ? "auth_required" : TEMPORARY.has(code) ? "retryable" : "user_action";

async function bounded<T>(
	{ timeoutMs, refuse }: EmployeeToolRole & { timeoutMs: number },
	parent: AbortSignal | undefined,
	run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
	if (parent?.aborted) throw refuse("cancelled");
	const controller = new AbortController();
	let clean = () => {};
	const stopped = new Promise<never>((_resolve, reject) => {
		const stop = (code: string) => {
			controller.abort();
			reject(refuse(code));
		};
		const cancel = () => stop("cancelled");
		const timer = setTimeout(() => stop("timeout"), timeoutMs);
		parent?.addEventListener("abort", cancel, { once: true });
		clean = () => {
			clearTimeout(timer);
			parent?.removeEventListener("abort", cancel);
		};
	});
	try {
		return await Promise.race([run(controller.signal), stopped]);
	} finally {
		clean();
	}
}

/** A refusal names its code, so that the employee can say what is missing instead of guessing or trying
 * again. Only a cancelled request throws. */
export function createEmployeeToolAnswer(role: EmployeeToolRole) {
	const timeoutMs = role.timeoutMs ?? 30_000;
	if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) throw role.refuse("configuration");
	const known = (error: unknown): error is CodedError =>
		error instanceof ReviewError || role.safe.some((type) => error instanceof type);
	return async <T>(signal: AbortSignal | undefined, run: (signal: AbortSignal) => Promise<T>) => {
		try {
			return { success: true as const, analysis: await bounded({ ...role, timeoutMs }, signal, run) };
		} catch (error) {
			const invalid = error instanceof z.ZodError ? "invalid_arguments" : "verification_unavailable";
			const refusal = known(error) ? error : role.refuse(invalid);
			const { code, message } = refusal;
			if (code === "cancelled") throw refusal;
			return { success: false as const, error: message, blocker: { code }, error_type: errorType(code) };
		}
	};
}

interface EmployeeTools {
	answer: ReturnType<typeof createEmployeeToolAnswer>;
	/** Who asks. Throws without an identity. */
	who: (context?: MCPExecutionContext) => ReviewPrincipal;
}
interface NamedTool {
	name: string;
	description: string;
}
interface SourceReader {
	readSource: (
		ref: unknown,
		who: ReviewPrincipal,
		offset: number,
		maxChars: number,
		signal: AbortSignal,
	) => Promise<unknown>;
	sourceMetadata: (
		ref: unknown,
		operation: "read" | "export",
		who: ReviewPrincipal,
		signal: AbortSignal,
	) => Promise<unknown>;
}

/** Declare the tools of a role. Each one checks its arguments, knows who asks, and answers a refusal with its code. */
export function employeeQueryTool<Who>({
	answer,
	who,
}: Pick<EmployeeTools, "answer"> & { who: (context?: MCPExecutionContext) => Who }) {
	return <S extends z.ZodRawShape>(
		name: string,
		description: string,
		inputSchema: z.ZodObject<S>,
		run: (args: z.infer<z.ZodObject<S>>, who: Who, signal: AbortSignal) => Promise<unknown>,
	): ServerTemplate["tools"][number] => ({
		name,
		type: "query",
		description,
		inputSchema,
		handler: async (args, context, signal) =>
			answer(signal, (active) => run(inputSchema.parse(args), who(context), active)),
	});
}

/** Read one page of a source of the task, and confirm a source without its text. */
export function employeeSourceTools({
	answer,
	who,
	service,
	sourceRef,
	read,
}: EmployeeTools & { service: SourceReader; sourceRef: z.ZodType; read: NamedTool }): ServerTemplate["tools"] {
	return [
		{
			...read,
			type: "query",
			inputSchema: z
				.object({
					sourceRef,
					offset: z.number().int().min(0).default(0),
					maxChars: z.number().int().min(1).max(32000).default(16000),
				})
				.strict(),
			handler: async (args, context, signal) =>
				answer(signal, (active) =>
					service.readSource(args.sourceRef, who(context), args.offset, args.maxChars, active),
				),
		},
		{
			name: "get_context_source_metadata",
			type: "query",
			description:
				"Revalidate current source/asset/task/principal access and return exact metadata without source text.",
			inputSchema: z.object({ sourceRef, operation: z.enum(["read", "export"]).default("read") }).strict(),
			handler: async (args, context, signal) =>
				answer(signal, (active) => service.sourceMetadata(args.sourceRef, args.operation, who(context), active)),
		},
	];
}

/** Submit work for review, see where the review stands, and save what was approved. None of them approves:
 * people decide in the review command, or a policy that the owner set. */
export function employeeReviewTools({
	answer,
	who,
	workflow,
	candidate,
	subject,
	save,
}: EmployeeTools & {
	/** Throws if the host configured no review. */
	workflow: () => EmployeeReviewWorkflow;
	candidate: z.ZodType;
	/** What is reviewed, such as `forecast`. */
	subject: string;
	save: NamedTool;
}): ServerTemplate["tools"] {
	const expectedHead = z
		.string()
		.regex(/^[a-f0-9]{64}$/)
		.nullable();
	return [
		{
			name: "prepare_review",
			type: "command",
			description: `Persist an exact unreviewed work/context/evaluation/${subject} revision for separate human inspection. Does not approve any decision.`,
			inputSchema: z.object({ candidate, expectedHead }).strict(),
			handler: async (args, context, signal) =>
				answer(signal, (active) => workflow().prepare(args.candidate, who(context), args.expectedHead, active)),
		},
		{
			name: "get_review_status",
			type: "query",
			description:
				"Read the current exact scoped human-review checkpoint after restart, revision, rejection or approval; current source rights still apply.",
			inputSchema: z.object({ reviewId: z.string().min(1).max(128).optional() }).strict(),
			handler: async (args, context, signal) => answer(signal, () => workflow().status(args.reviewId, who(context))),
		},
		{
			...save,
			type: "command",
			inputSchema: reviewExecutionSchema,
			handler: async (args, context, signal) =>
				answer(signal, (active) => workflow().execute(args, who(context), active)),
		},
	];
}
