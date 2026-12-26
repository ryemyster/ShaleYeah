/** Reads one input of a task and proves that it is exactly the source that the task names. A server does this
 * itself, whoever fetched the bytes, because a host may bring its own way to fetch. */
import { createHash } from "node:crypto";
import {
	type ArtifactRef,
	type PluggableSourceArtifact,
	type SourceArtifact,
	type TaskAssignment,
	validateSourceContract,
} from "@shaleyeah/contracts";
import { reviewJson } from "./employee-review.js";
import type { MCPPrincipal } from "./mcp-http-access.js";

const MAX_BYTES = 8_000_000;
export type SourceUse = "read" | "export";
type Source = SourceArtifact | PluggableSourceArtifact;
export interface BoundSourceRole {
	fetchSource: (
		reference: { id: string; revision: string },
		who: MCPPrincipal,
		use: SourceUse,
		signal?: AbortSignal,
	) => Promise<{ artifact: unknown; bytes: Uint8Array }>;
	contentGuard: (text: string) => Promise<boolean>;
	maxSourceAgeSeconds: number;
	formats: readonly Source["format"][];
	/** What a caller needs beside the right customer and employee. */
	scopes: readonly string[];
	refuse: (code: string) => Error;
	clock?: () => Date;
}

function holds(bytes: unknown, source: Source): bytes is Uint8Array {
	return (
		bytes instanceof Uint8Array &&
		bytes.byteLength <= MAX_BYTES &&
		bytes.byteLength === source.byteLength &&
		createHash("sha256").update(bytes).digest("hex") === source.evidence.hash.value
	);
}

export function createBoundSourceReader(role: BoundSourceRole) {
	const { refuse, contentGuard, clock = () => new Date() } = role;
	const running = (signal?: AbortSignal) => {
		if (signal?.aborted) throw refuse("cancelled");
	};
	function check(artifact: unknown, reference: ArtifactRef, task: TaskAssignment): Source {
		const source = validateSourceContract(structuredClone(artifact), {
			expectedScope: task.scope,
			expectedTaskRevision: task.revision,
		});
		if (
			source.kind !== "source-artifact" ||
			!role.formats.includes(source.format) ||
			reviewJson(source.artifact) !== reviewJson(reference)
		)
			throw refuse("source_binding_mismatch");
		return source;
	}
	const fresh = (asOf: string) => {
		const age = clock().getTime() - Date.parse(asOf);
		if (!Number.isFinite(age) || age < 0 || age > role.maxSourceAgeSeconds * 1000) throw refuse("stale_source");
	};

	return async (
		reference: ArtifactRef,
		task: TaskAssignment,
		who: MCPPrincipal,
		use: SourceUse,
		signal?: AbortSignal,
	) => {
		running(signal);
		const { customerId, employeeId } = task.scope;
		if (who.customerId !== customerId || who.employeeId !== employeeId) throw refuse("access_denied");
		if (!role.scopes.every((scope) => who.scopes.includes(scope))) throw refuse("access_denied");
		const { id, revision } = reference;
		const fetched = await role.fetchSource({ id, revision }, who, use, signal);
		const source = check(fetched.artifact, reference, task);
		if (!holds(fetched.bytes, source)) throw refuse("source_binding_mismatch");
		// Copy before awaiting host guards: the connector's buffer may be reused.
		const bytes = Uint8Array.from(fetched.bytes);
		const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
		if (!(await contentGuard(text)) || !(await contentGuard(reviewJson(source)))) throw refuse("unsafe_content");
		fresh(source.evidence.asOf);
		running(signal);
		return { source, bytes, text };
	};
}
export type BoundSourceReader = ReturnType<typeof createBoundSourceReader>;
export type BoundSource = Awaited<ReturnType<BoundSourceReader>>;
