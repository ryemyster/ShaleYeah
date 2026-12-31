/** Everything a server does with the sources of one task, whatever its subject is: which sources they are, that
 * they are the exact and current ones, and that nothing leaves the server after the rights to them ended. */
import { type TaskAssignment, validateContract } from "@shaleyeah/contracts";
import { z } from "zod";
import { type BoundSource, type BoundSourceRole, createBoundSourceReader, type SourceUse } from "./bound-source.js";
import { reviewJson } from "./employee-review.js";
import type { MCPPrincipal } from "./mcp-http-access.js";

const MAX_TOTAL_BYTES = 8_000_000;
const MAX_AGE_SECONDS = 31_536_000;
const identifier = z
	.string()
	.min(1)
	.max(128)
	.regex(/^[A-Za-z0-9_.:/-]+$/);
/** One exact version of something. */
export const exactRefSchema = z.object({ id: identifier, revision: identifier }).strict();
type ExactRef = z.infer<typeof exactRefSchema>;

/** What a host gives a server. */
export interface TaskSourceOptions {
	/** The task, the references to its sources and a value that changes with the rights to them. Asked again for
	 * every use and before every answer. */
	current: () => Promise<unknown>;
	fetchSource: BoundSourceRole["fetchSource"];
	contentGuard: (text: string) => Promise<boolean>;
	maxSourceAgeSeconds: number;
	clock?: () => Date;
}

/** What is particular to a role. */
export interface TaskSourceRole<Name extends string, Own extends object = object> {
	/** The settings that say which input of the task is which, such as `policySourceRef`. */
	references: readonly Name[];
	/** How many inputs a task may have in all. Without it, only the named ones. */
	maxSources?: number;
	formats: BoundSourceRole["formats"];
	scopes: BoundSourceRole["scopes"];
	/** `help` says what is there, so that the caller can correct the call. It never holds a value or a path. */
	refuse: (code: string, help?: string) => Error;
	/** The codes of a failed read that the role reports as a result of its own, such as `source_unavailable` for a
	 * role that checks data. Such an input is listed in `unread`. The inputs in `references` are always needed, and a
	 * missing right always stops the work. */
	mayBeUnread?: readonly string[];
	/** Settings of the role's own, beside the sources, such as declared scenarios. They are read again for every use. */
	settings?: { [Key in keyof Own]: z.ZodType<Own[Key]> };
	/** Refuse settings that do not fit the task. */
	check?: (config: Configuration<Name, Own>) => void;
}

type Configuration<Name extends string, Own extends object = object> = Record<Name, ExactRef> &
	Own & { task: TaskAssignment; authorityRevision: string };
/** The sources of a task as they were read together. */
export interface TaskPacket<Name extends string, Own extends object = object> {
	config: Configuration<Name, Own>;
	snapshots: BoundSource[];
	/** The inputs that gave nothing to work with, and why. Empty unless the role has `mayBeUnread`. */
	unread: { ref: ExactRef; code: string }[];
}
const RIGHTS = new Set(["access_denied", "authority_denied", "source_use_denied", "scope_mismatch"]);

export const sameRef = (a: ExactRef, b: ExactRef) => a.id === b.id && a.revision === b.revision;
const isUnique = (values: readonly string[]) => new Set(values).size === values.length;

const MOST_NAMED = 12;
/** What a caller may know about the task to correct a call. Without it a model took one wrong ID for missing data. */
function helpWith({ id, revision, scope, inputs }: TaskAssignment, who: MCPPrincipal, scopes: readonly string[]) {
	const works = who.customerId === scope.customerId && who.employeeId === scope.employeeId;
	if (!works || !scopes.every((name) => who.scopes.includes(name))) return {};
	const named = inputs.slice(0, MOST_NAMED).map((input) => `${input.id} (revision ${input.revision})`);
	return {
		id,
		task: `This task has the revision ${revision}. A new revision of the work changes nothing about it`,
		sources: `The sources of this task are: ${named.join(", ")}`,
	};
}

const wholeNumber = z.number().int();
const pageSchema = z.object({ offset: wholeNumber.min(0), maxChars: wholeNumber.min(1).max(32_000) });
/** A part of a text, counted in Unicode code points, so that no character is cut in half. */
function page(text: string, offset: number, maxChars: number) {
	const points = Array.from(text);
	const end = offset + maxChars;
	return {
		text: points.slice(offset, end).join(""),
		offset,
		offsetUnit: "unicode-code-points" as const,
		nextOffset: end < points.length ? end : null,
	};
}

function createTaskSources<Name extends string, Own extends object>(
	options: TaskSourceOptions,
	role: TaskSourceRole<Name, Own>,
) {
	const { references, maxSources = references.length, mayBeUnread = [], refuse } = role;
	const { contentGuard, maxSourceAgeSeconds, clock = () => new Date() } = options;
	const age = wholeNumber.min(1).max(MAX_AGE_SECONDS);
	const hooks = [options.current, options.fetchSource, contentGuard];
	if (mayBeUnread.some((code) => RIGHTS.has(code))) throw refuse("configuration");
	if (!age.safeParse(maxSourceAgeSeconds).success || hooks.some((hook) => typeof hook !== "function"))
		throw refuse("configuration");
	const read = createBoundSourceReader({ ...options, ...role });
	const settings = z
		.object({
			task: z.unknown(),
			authorityRevision: z.string().regex(/^[a-f0-9]{64}$/),
			...role.settings,
			...Object.fromEntries(references.map((name) => [name, exactRefSchema])),
		})
		.strict();

	const configuration = async (): Promise<Configuration<Name, Own>> => {
		const config = settings.parse(structuredClone(await options.current()));
		const task = validateContract(config.task);
		if (task.kind !== "task-assignment" || ["completed", "cancelled", "failed"].includes(task.status))
			throw refuse("task_unavailable");
		const named = references.map((name) => exactRefSchema.parse(Reflect.get(config, name)));
		const { inputs } = task;
		if (
			inputs.length < references.length ||
			inputs.length > maxSources ||
			!isUnique(inputs.map(({ id }) => id)) ||
			!isUnique(named.map(({ id }) => id)) ||
			named.some((ref) => !inputs.some((input) => sameRef(input, ref)))
		)
			throw refuse("source_binding_mismatch");
		const checked = { ...config, task } as unknown as Configuration<Name, Own>;
		role.check?.(checked);
		return checked;
	};
	const assertCurrent = async (config: Configuration<Name, Own>, signal?: AbortSignal) => {
		if (reviewJson(config) !== reviewJson(await configuration())) throw refuse("revision_mismatch");
		if (signal?.aborted) throw refuse("cancelled");
	};
	const assertThisTask = (ref: ExactRef, task: TaskAssignment, who: MCPPrincipal) => {
		if (sameRef(ref, task)) return;
		const help = helpWith(task, who, role.scopes);
		throw refuse("revision_mismatch", ref.id === help.id ? help.task : undefined);
	};
	/** Why an input gave nothing to work with, if the role goes on without it. Throws for any other failure. */
	const unreadCode = (error: unknown, input: ExactRef, config: Configuration<Name, Own>) => {
		const code = error instanceof Error ? Reflect.get(error, "code") : undefined;
		const isNeeded = references.some((name) => sameRef(input, config[name]));
		if (typeof code !== "string" || isNeeded || !mayBeUnread.includes(code)) throw error;
		return { ref: { id: input.id, revision: input.revision }, code };
	};
	/** Time passes while a server works, so a source that was fresh when it was read may no longer be. */
	const assertFresh = (snapshots: readonly BoundSource[]) => {
		for (const { source } of snapshots) {
			const age = clock().getTime() - Date.parse(source.evidence.asOf);
			if (!(age >= 0 && age <= maxSourceAgeSeconds * 1000)) throw refuse("stale_source");
		}
	};
	/** Refuse a wrong page before a source is opened. */
	const checkPage = (offset: number, maxChars: number) => {
		if (!pageSchema.safeParse({ offset, maxChars }).success) throw refuse("invalid_pagination");
	};
	const one = async (reference: unknown, use: SourceUse, who: MCPPrincipal, signal?: AbortSignal) => {
		const ref = exactRefSchema.parse(reference);
		const config = await configuration();
		const input = config.task.inputs.find((item) => sameRef(item, ref));
		if (!input) throw refuse("source_not_supplied", helpWith(config.task, who, role.scopes).sources);
		const snapshot = await read(input, config.task, who, use, signal);
		await assertCurrent(config, signal);
		assertFresh([snapshot]);
		return snapshot;
	};

	return {
		/** Read every source of the task, for one purpose. */
		async load(
			taskRef: unknown,
			who: MCPPrincipal,
			use: SourceUse,
			signal?: AbortSignal,
		): Promise<TaskPacket<Name, Own>> {
			if (signal?.aborted) throw refuse("cancelled");
			const ref = exactRefSchema.parse(taskRef);
			const config = await configuration();
			assertThisTask(ref, config.task, who);
			if (!(await contentGuard(reviewJson(config)))) throw refuse("unsafe_content");
			const snapshots: BoundSource[] = [];
			const unread: TaskPacket<Name, Own>["unread"] = [];
			let size = 0;
			for (const input of config.task.inputs) {
				try {
					snapshots.push(await read(input, config.task, who, use, signal));
				} catch (error) {
					unread.push(unreadCode(error, input, config));
					continue;
				}
				size += snapshots.at(-1)?.bytes.byteLength ?? 0;
				if (size > MAX_TOTAL_BYTES) throw refuse("source_limit");
			}
			await assertCurrent(config, signal);
			return { config, snapshots, unread };
		},
		/** What every result says about where it comes from. */
		provenance({ config: { task }, snapshots }: TaskPacket<Name, Own>) {
			return { taskRef: { id: task.id, revision: task.revision }, sourceArtifacts: snapshots.map((s) => s.source) };
		},
		/** The source that a setting names. */
		named({ config, snapshots }: TaskPacket<Name, Own>, name: Name): BoundSource {
			const snapshot = snapshots.find(({ source }) => sameRef(source.artifact, config[name]));
			if (!snapshot) throw refuse("source_binding_mismatch");
			return snapshot;
		},
		/** The content of a JSON source. */
		json({ text }: BoundSource): unknown {
			try {
				return JSON.parse(text);
			} catch {
				throw refuse("invalid_content");
			}
		},
		/** Give out a result, if it holds no secret and the task, the rights and the sources are still current. */
		async deliver<Result>({ config, snapshots }: TaskPacket<Name, Own>, result: Result, signal?: AbortSignal) {
			if (!(await contentGuard(reviewJson(result)))) throw refuse("unsafe_content");
			await assertCurrent(config, signal);
			assertFresh(snapshots);
			return result;
		},
		checkPage,
		/** A page of a text inside a source, such as one section of a document. */
		page(text: string, offset: number, maxChars: number) {
			checkPage(offset, maxChars);
			return page(text, offset, maxChars);
		},
		async readSource(reference: unknown, who: MCPPrincipal, offset = 0, maxChars = 16_000, signal?: AbortSignal) {
			checkPage(offset, maxChars);
			const { source, text } = await one(reference, "read", who, signal);
			return { sourceArtifact: source, ...page(text, offset, maxChars) };
		},
		async sourceMetadata(reference: unknown, operation: SourceUse, who: MCPPrincipal, signal?: AbortSignal) {
			const use = z.enum(["read", "export"]).parse(operation);
			return { sourceArtifact: (await one(reference, use, who, signal)).source, operation: use };
		},
		/** What the review workflow stores beside the work, so that a reviewer sees the exact source. */
		async reviewSource(id: string, who: MCPPrincipal, signal?: AbortSignal) {
			const input = (await configuration()).task.inputs.find((item) => item.id === id);
			if (!input) throw refuse("source_not_supplied");
			const { source, bytes } = await one({ id, revision: input.revision }, "export", who, signal);
			const { artifact, evidence, retrievedAt } = source;
			return { artifact: { artifact, evidence, retrievedAt }, bytes };
		},
	};
}
type TaskSources<Name extends string, Own extends object> = ReturnType<typeof createTaskSources<Name, Own>>;

/** A role's service. It answers what every server answers in the same way, and the role adds its own work. */
export abstract class TaskSourceService<Name extends string, Own extends object = object> {
	protected readonly sources: TaskSources<Name, Own>;
	readonly readSource: TaskSources<Name, Own>["readSource"];
	readonly sourceMetadata: TaskSources<Name, Own>["sourceMetadata"];
	readonly reviewSource: TaskSources<Name, Own>["reviewSource"];
	constructor(options: TaskSourceOptions, role: TaskSourceRole<Name, Own>) {
		this.sources = createTaskSources(options, role);
		({
			readSource: this.readSource,
			sourceMetadata: this.sourceMetadata,
			reviewSource: this.reviewSource,
		} = this.sources);
	}
}
