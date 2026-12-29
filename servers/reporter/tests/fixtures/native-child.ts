import { type ExecFileOptions, execFile } from "node:child_process";
import { performance } from "node:perf_hooks";
import { promisify } from "node:util";
import { z } from "zod";

const execute = promisify(execFile);
const prefix = "REPORTER_NATIVE_PHASE ";
const count = z.number().int().min(0).max(1_000_000).nullable().default(null);
/** What the employee's process may say about itself: where it is, and how often it asked. */
const reportSchema = z.object({
	phase: z.string().regex(/^[a-z-]{1,32}$/),
	provider: z.enum(["gemini", "anthropic"]).nullable().default(null),
	runtimeElapsedMs: z.number().min(0).max(86_400_000).nullable().default(null),
	sourceCalls: count,
	modelCalls: count,
	countCalls: count,
});
type Report = z.infer<typeof reportSchema>;
const measureSchema = z.object({
	contextLimitHit: z.boolean().nullable().default(null),
	inputBytes: z.number().int().min(0).max(8_000_000).nullable().default(null),
});
const ERRORS = "AssertionError|ContextError|EvaluationError|MCPClientError|ValueError|KeyError|RuntimeError|TypeError";
const systemCodes = new Set(["ENOENT", "EACCES", "EPERM", "ABORT_ERR", "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"]);

function parsed<T>(schema: z.ZodType<T>, text: string): T | undefined {
	try {
		return schema.safeParse(JSON.parse(text)).data;
	} catch {
		return undefined;
	}
}
/** The last value of each field, because a phase names only what it knows. */
const latest = (reports: Report[]) =>
	reports.reduce<Partial<Report>>(
		(all, report) => ({ ...all, ...Object.fromEntries(Object.entries(report).filter(([, value]) => value !== null)) }),
		{},
	);

/** Names, numbers and the line of the fixture. Every other word of stderr stays private. */
function safePhases(stderr: string) {
	const lines = stderr.split("\n");
	const marked = lines.filter((line) => line.startsWith(prefix)).map((line) => line.slice(prefix.length));
	const reports = marked.flatMap((text) => parsed(reportSchema, text) ?? []);
	const working = reports.filter(({ phase }) => !["cleanup", "completed"].includes(phase));
	const failures = [...stderr.matchAll(new RegExp(`^(${ERRORS})(?::|$)`, "gm"))];
	const frames = [...stderr.matchAll(/^\s+File "[^"\n]*[/\\]context-step\.py", line (\d{1,6}), in /gm)];
	const measured = lines.filter((line) => line.startsWith("AssertionError: {")).at(-1) ?? "";
	return {
		...latest(reports),
		lastWorkPhase: working.at(-1)?.phase ?? null,
		failureType: failures.at(-1)?.[1] ?? null,
		fixtureLine: frames.length ? Number(frames.at(-1)?.[1]) : null,
		...parsed(measureSchema, measured.slice("AssertionError: ".length)),
	};
}

type ChildFailure = Error & { code?: string | number; signal?: string; killed?: boolean; stderr?: string };
const safeCode = (code: ChildFailure["code"]) =>
	typeof code === "number" || (code !== undefined && systemCodes.has(code)) ? code : null;

/** Preserve real execution and deadlines, reporting only safe failure metadata. */
export async function runNativeChild(command: string, args: string[], options: ExecFileOptions) {
	const started = performance.now();
	const measured = () => ({ elapsedMs: Math.round(performance.now() - started), deadlineMs: options.timeout ?? null });
	try {
		const result = await execute(command, args, { ...options, encoding: "utf8" });
		return { ...result, diagnostics: { ...safePhases(result.stderr), ...measured(), code: 0 } };
	} catch (cause) {
		const { code, signal = null, killed = false, stderr = "" } = cause as ChildFailure;
		const diagnostics = { ...safePhases(stderr), ...measured(), code: safeCode(code), signal, killed };
		throw new Error(`Reporter native child failed: ${JSON.stringify(diagnostics)}`);
	}
}
