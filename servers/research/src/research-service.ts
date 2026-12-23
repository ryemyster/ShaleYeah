import { createHash } from "node:crypto";
import type { SourcePrincipal } from "@shaleyeah/connectors";
import {
	type ArtifactRef,
	type PluggableSourceArtifact,
	validateContract,
	validateSourceContract,
} from "@shaleyeah/contracts";
import { reviewJson } from "@shaleyeah/sdk";
import { z } from "zod";
import {
	buildResearchPacket,
	citeResearch,
	inspectResearchSources,
	parseResearchInputs,
	researchRefSchema,
} from "./research-packet.js";

const selectionSchema = z.object({ documentRef: researchRefSchema, sectionId: researchRefSchema.shape.id }).strict();
const configSchema = z
	.object({
		task: z.unknown(),
		authorityRevision: z.string().regex(/^[a-f0-9]{64}$/),
		planSourceRef: researchRefSchema,
		corpusSourceRef: researchRefSchema,
		policySourceRef: researchRefSchema,
	})
	.strict();
export interface ResearchSource {
	bytes: Uint8Array;
	artifact: PluggableSourceArtifact;
}
export interface ResearchServiceOptions {
	current: () => Promise<unknown>;
	fetchSource: (
		reference: { id: string; revision: string },
		who: SourcePrincipal,
		operation: "read" | "export",
		signal?: AbortSignal,
	) => Promise<ResearchSource>;
	contentGuard: (text: string) => Promise<boolean>;
	maxSourceAgeSeconds: number;
	clock?: () => Date;
}
export class ResearchServiceError extends Error {
	constructor(public readonly code: string) {
		super(`Research source work blocked: ${code}`);
	}
}
function deny(code: string): never {
	throw new ResearchServiceError(code);
}
const sameRef = (a: { id: string; revision: string }, b: { id: string; revision: string }) =>
	a.id === b.id && a.revision === b.revision;
const same = (a: unknown, b: unknown) => reviewJson(a) === reviewJson(b);
function json(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return deny("invalid_content");
	}
}
function pageBounds(offset: number, maxChars: number) {
	if (
		!Number.isSafeInteger(offset) ||
		offset < 0 ||
		!Number.isSafeInteger(maxChars) ||
		maxChars < 1 ||
		maxChars > 32000
	)
		deny("invalid_pagination");
}
function page(text: string, offset: number, maxChars: number) {
	pageBounds(offset, maxChars);
	const points = Array.from(text);
	return {
		text: points.slice(offset, offset + maxChars).join(""),
		offset,
		offsetUnit: "unicode-code-points" as const,
		nextOffset: offset + maxChars < points.length ? offset + maxChars : null,
	};
}

/** Current source bytes and read/export rights precede every useful Research result. */
export class ResearchPacketService {
	constructor(private readonly options: ResearchServiceOptions) {
		if (
			!Number.isSafeInteger(options.maxSourceAgeSeconds) ||
			options.maxSourceAgeSeconds < 1 ||
			options.maxSourceAgeSeconds > 31536000 ||
			[options.current, options.fetchSource, options.contentGuard].some((fn) => typeof fn !== "function")
		)
			deny("configuration");
	}
	private fresh(asOf: string, retrievedAt: string) {
		const timestamp = (this.options.clock?.() ?? new Date()).getTime();
		if (Date.parse(retrievedAt) > timestamp) deny("future_source_date");
		const age = timestamp - Date.parse(asOf);
		if (!Number.isFinite(age) || age < 0 || age > this.options.maxSourceAgeSeconds * 1000) deny("stale_source");
	}
	private async configuration() {
		const config = configSchema.parse(structuredClone(await this.options.current()));
		const task = validateContract(config.task);
		if (task.kind !== "task-assignment" || ["completed", "cancelled", "failed"].includes(task.status))
			deny("task_unavailable");
		const refs = [config.planSourceRef, config.corpusSourceRef, config.policySourceRef];
		if (
			task.inputs.length !== 3 ||
			new Set(task.inputs.map((r) => r.id)).size !== 3 ||
			new Set(refs.map((r) => r.id)).size !== 3 ||
			refs.some((r) => !task.inputs.some((i) => sameRef(i, r)))
		)
			deny("source_binding_mismatch");
		return { ...config, task };
	}
	private async assertCurrent(
		config: Awaited<ReturnType<ResearchPacketService["configuration"]>>,
		signal?: AbortSignal,
	) {
		if (!same(config, await this.configuration())) deny("revision_mismatch");
		if (signal?.aborted) deny("cancelled");
	}
	private async fetchBound(
		reference: ArtifactRef,
		config: Awaited<ReturnType<ResearchPacketService["configuration"]>>,
		who: SourcePrincipal,
		operation: "read" | "export",
		signal?: AbortSignal,
	) {
		if (signal?.aborted) deny("cancelled");
		if (
			who.customerId !== config.task.scope.customerId ||
			who.employeeId !== config.task.scope.employeeId ||
			!who.scopes.includes("research:read") ||
			!who.scopes.includes("source:read")
		)
			deny("access_denied");
		const fetched = await this.options.fetchSource(
			{ id: reference.id, revision: reference.revision },
			who,
			operation,
			signal,
		);
		const source = validateSourceContract(structuredClone(fetched.artifact), {
			expectedScope: config.task.scope,
			expectedTaskRevision: config.task.revision,
		});
		if (
			source.kind !== "source-artifact" ||
			source.format !== "json" ||
			!same(source.artifact, reference) ||
			!(fetched.bytes instanceof Uint8Array)
		)
			deny("source_binding_mismatch");
		const bytes = Uint8Array.from(fetched.bytes);
		if (
			bytes.byteLength > 8_000_000 ||
			bytes.byteLength !== source.byteLength ||
			createHash("sha256").update(bytes).digest("hex") !== source.evidence.hash.value
		)
			deny("source_binding_mismatch");
		let text: string;
		try {
			text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
		} catch {
			return deny("invalid_content");
		}
		if (
			(await this.options.contentGuard(text)) !== true ||
			(await this.options.contentGuard(reviewJson(json(text)))) !== true ||
			(await this.options.contentGuard(reviewJson(source))) !== true
		)
			deny("unsafe_content");
		this.fresh(source.evidence.asOf, source.retrievedAt);
		if (signal?.aborted) deny("cancelled");
		return { source, bytes, text };
	}
	private async load(reference: unknown, who: SourcePrincipal, operation: "read" | "export", signal?: AbortSignal) {
		if (signal?.aborted) deny("cancelled");
		const ref = researchRefSchema.parse(reference),
			config = await this.configuration();
		if (!sameRef(ref, config.task)) deny("revision_mismatch");
		const snapshots: Awaited<ReturnType<ResearchPacketService["fetchBound"]>>[] = [];
		let size = 0;
		for (const input of config.task.inputs) {
			const snapshot = await this.fetchBound(input, config, who, operation, signal);
			if ((size += snapshot.bytes.byteLength) > 8_000_000) deny("source_limit");
			snapshots.push(snapshot);
		}
		const text = (ref: { id: string; revision: string }) =>
			snapshots.find((s) => sameRef(s.source.artifact, ref))!.text;
		const inputs = parseResearchInputs(
			json(text(config.planSourceRef)),
			json(text(config.corpusSourceRef)),
			json(text(config.policySourceRef)),
		);
		if (Date.parse(inputs.plan.asOf) > (this.options.clock?.() ?? new Date()).getTime()) deny("future_research_date");
		await this.assertCurrent(config, signal);
		return { config, snapshots, ...inputs };
	}
	private publicPacket(packet: Awaited<ReturnType<ResearchPacketService["load"]>>) {
		return {
			taskRef: { id: packet.config.task.id, revision: packet.config.task.revision },
			sourceArtifact: packet.snapshots.find((s) => sameRef(s.source.artifact, packet.config.corpusSourceRef))!.source,
			sourceArtifacts: packet.snapshots.map((s) => s.source),
		};
	}
	private async deliver<T>(packet: Awaited<ReturnType<ResearchPacketService["load"]>>, value: T, signal?: AbortSignal) {
		if ((await this.options.contentGuard(reviewJson(value))) !== true) deny("unsafe_content");
		await this.assertCurrent(packet.config, signal);
		for (const snapshot of packet.snapshots) this.fresh(snapshot.source.evidence.asOf, snapshot.source.retrievedAt);
		return value;
	}
	private evidence(packet: Awaited<ReturnType<ResearchPacketService["load"]>>, input: unknown) {
		const ref = selectionSchema.parse(input);
		const documents = packet.corpus.documents.filter((d) => sameRef(d, ref.documentRef));
		const section = documents.length === 1 ? documents[0].sections.find((s) => s.id === ref.sectionId) : undefined;
		if (!section) deny("evidence_unavailable");
		return { document: documents[0], section };
	}
	async inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		return this.deliver(
			packet,
			{
				...this.publicPacket(packet),
				plan: packet.plan,
				policy: packet.policy,
				research: inspectResearchSources(packet.plan, packet.corpus, packet.policy),
				reviewStatus: "unreviewed",
			},
			signal,
		);
	}
	async calculate(reference: unknown, view: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const selected = z.enum(["market", "competition"]).parse(view);
		const packet = await this.load(reference, who, "read", signal);
		if (packet.plan.queryType !== selected) deny("query_type_mismatch");
		return this.deliver(
			packet,
			{
				...this.publicPacket(packet),
				queryType: selected,
				plan: packet.plan,
				research: inspectResearchSources(packet.plan, packet.corpus, packet.policy),
			},
			signal,
		);
	}
	async readEvidence(
		reference: unknown,
		selection: unknown,
		who: SourcePrincipal,
		offset = 0,
		maxChars = 16000,
		signal?: AbortSignal,
	) {
		const packet = await this.load(reference, who, "read", signal);
		const { document, section } = this.evidence(packet, selection);
		return this.deliver(
			packet,
			{
				...this.publicPacket(packet),
				documentRef: { id: document.id, revision: document.revision },
				sectionId: section.id,
				...page(section.text, offset, maxChars),
			},
			signal,
		);
	}
	async cite(reference: unknown, selection: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		return this.deliver(
			packet,
			{ ...this.publicPacket(packet), citation: citeResearch(packet.corpus, selection) },
			signal,
		);
	}
	async draft(reference: unknown, proposal: unknown, revision: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const workRevision = researchRefSchema.shape.revision.parse(revision);
		const packet = await this.load(reference, who, "export", signal);
		const research = buildResearchPacket(packet.plan, packet.corpus, packet.policy, proposal);
		const evidenceIds = packet.snapshots.map((s) => s.source.evidence.id);
		const identity = createHash("sha256").update(reviewJson(packet.config.task.scope)).digest("hex");
		const work = validateContract({
			contractVersion: "0.1.0",
			kind: "work-product",
			scope: packet.config.task.scope,
			taskRevision: packet.config.task.revision,
			artifact: {
				id: `work.research.${identity}`,
				revision: workRevision,
				uri: `urn:shaleyeah:research:${identity}:${encodeURIComponent(workRevision)}`,
			},
			status: research.status !== "blocked" ? "ready_for_review" : "blocked",
			inputs: packet.config.task.inputs,
			evidence: packet.snapshots.map((s) => s.source.evidence),
			findings: research.findings.map((finding) => ({
				id: finding.id,
				basis: "measured",
				value: finding.statement,
				unit: "source-reported-excerpt",
				evidenceIds,
				assumptionIds: [],
				reason: "Exact attributed excerpt; not independently verified field truth",
			})),
			assumptions: [],
			uncertainty:
				"Literal source reporting with unresolved disagreements. Relevance and professional truth require separate review; no investment, publication or memory authority.",
			blockers: research.coverageGaps
				.filter((gap) => gap.blocking)
				.map((gap) => ({
					code: "missing_input",
					message: `Research source coverage requires correction: ${gap.code}`,
					references: [],
				})),
			review: { status: "unreviewed", decisionRefs: [] },
		});
		if (work.kind !== "work-product") deny("invalid_work");
		return this.deliver(packet, { ...this.publicPacket(packet), work, research }, signal);
	}
	private async source(reference: unknown, operation: "read" | "export", who: SourcePrincipal, signal?: AbortSignal) {
		const ref = researchRefSchema.parse(reference),
			config = await this.configuration();
		const input = config.task.inputs.find((r) => sameRef(r, ref));
		if (!input) deny("source_binding_mismatch");
		const snapshot = await this.fetchBound(input, config, who, operation, signal);
		await this.assertCurrent(config, signal);
		this.fresh(snapshot.source.evidence.asOf, snapshot.source.retrievedAt);
		return snapshot;
	}
	async readSource(reference: unknown, who: SourcePrincipal, offset = 0, maxChars = 16000, signal?: AbortSignal) {
		pageBounds(offset, maxChars);
		const snapshot = await this.source(reference, "read", who, signal);
		return { sourceArtifact: snapshot.source, ...page(snapshot.text, offset, maxChars) };
	}
	async sourceMetadata(reference: unknown, operation: "read" | "export", who: SourcePrincipal, signal?: AbortSignal) {
		z.enum(["read", "export"]).parse(operation);
		return { sourceArtifact: (await this.source(reference, operation, who, signal)).source, operation };
	}
	async reviewSource(id: string, who: SourcePrincipal, signal?: AbortSignal) {
		const config = await this.configuration(),
			input = config.task.inputs.find((r) => r.id === id);
		if (!input) deny("source_binding_mismatch");
		const snapshot = await this.source({ id: input.id, revision: input.revision }, "export", who, signal);
		return {
			artifact: {
				artifact: snapshot.source.artifact,
				evidence: snapshot.source.evidence,
				retrievedAt: snapshot.source.retrievedAt,
			},
			bytes: snapshot.bytes,
		};
	}
}
