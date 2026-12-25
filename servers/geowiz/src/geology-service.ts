/** What Geowiz does with the sources of one task: it reads only those, measures them, and writes the work that
 * a reviewer sees. The Geologist adds its own words. It never supplies a measurement or evidence. */
import { createHash } from "node:crypto";
import type { ConnectorRuntime, FetchedSource, SourcePrincipal } from "@shaleyeah/connectors";
import { type TaskAssignment, validateContract, type WorkProduct } from "@shaleyeah/contracts";
import { exactRefSchema, reviewJson, type SourceUse, sameRef } from "@shaleyeah/sdk";
import { z } from "zod";
import { parseLASFile } from "./tools/las-parse.js";
import { reviewLAS } from "./tools/las-review.js";

type Finding = WorkProduct["findings"][number];
type ExactRef = z.infer<typeof exactRefSchema>;
const text = z.string().min(1).max(4096);

/** Everything that the Geologist writes about a finding. */
export const findingSchema = z
	.object({
		findingType: z.enum(["formation", "well-log", "quality-assessment", "seismic", "general"]),
		title: z.string().min(1).max(256),
		summary: z.string().min(1).max(16384),
		confidence: z.number().min(0).max(1).describe("The writer's own estimate. Nobody has calibrated it"),
		dataSource: exactRefSchema.shape.id.describe("ID of the task's source that the finding rests on"),
		assumptions: z.array(text).max(32).describe("What the finding takes for granted. Empty if nothing"),
		uncertainty: text.describe("What is not known or not checked"),
	})
	.strict();

export class GeologyError extends Error {
	constructor(public readonly code: string) {
		super(`Geology work blocked: ${code}`);
		this.name = "GeologyError";
	}
}

export interface GeologyServiceOptions {
	/** The task and a value that changes with the rights to its sources. Asked again for every use. */
	current: () => Promise<{ task: TaskAssignment; authorityRevision: string }>;
	sources: ConnectorRuntime;
	/** Reads one source for one use, after a check of who asks and what the source may be used for. */
	fetchSource: (ref: ExactRef, who: SourcePrincipal, use: SourceUse, signal?: AbortSignal) => Promise<FetchedSource>;
	contentGuard: (text: string) => Promise<boolean>;
}

const OWN_WORDS = {
	id: "assumption.own-words",
	statement: "The title, summary, confidence and uncertainty are the Geologist's own words. Geowiz did not check them.",
};

export class GeologyService {
	constructor(private readonly options: GeologyServiceOptions) {}

	/** Read a source by its ID, its address in the task, or its configured location. A path can name nothing else. */
	async readPath(name: string, who: SourcePrincipal, signal?: AbortSignal) {
		const { task } = await this.options.current();
		const input = task.inputs.find(({ id, uri }) => name === id || name === uri);
		return this.readById(input?.id ?? this.located(name), who, signal);
	}
	private located(location: string) {
		try {
			return this.options.sources.requestForPath(location).sourceRef.id;
		} catch {
			// Not a question of rights, and it says nothing about what else exists.
			throw new GeologyError("source_not_supplied");
		}
	}
	async readById(id: string, who: SourcePrincipal, signal?: AbortSignal) {
		return this.options.fetchSource(await this.input(id), who, "read", signal);
	}
	/** Give a parser a private copy of exactly the bytes that were read. */
	parse<T>(source: FetchedSource, who: SourcePrincipal, run: (file: string) => Promise<T>, signal?: AbortSignal) {
		return this.options.sources.withSnapshot(source, who, run, signal);
	}
	describe(source: FetchedSource, who: SourcePrincipal, signal?: AbortSignal) {
		return this.options.sources.describe(source, who, signal);
	}
	async health(id: string, who: SourcePrincipal, signal?: AbortSignal) {
		await this.input(id);
		const { sources } = this.options;
		return sources.health({ ...sources.request(id), operation: "health" }, who, signal);
	}

	/** Confirm an exact source of the task without its content. */
	async sourceMetadata(reference: ExactRef, operation: SourceUse, who: SourcePrincipal, signal?: AbortSignal) {
		if (!sameRef(await this.input(reference.id), reference)) throw new GeologyError("source_not_supplied");
		const { artifact } = await this.options.fetchSource(reference, who, operation, signal);
		return { sourceArtifact: artifact, operation };
	}
	/** What the review stores beside the work, so that a reviewer sees the exact source. */
	async reviewSource(id: string, who: SourcePrincipal, signal?: AbortSignal) {
		return this.options.fetchSource(await this.input(id), who, "export", signal);
	}
	/** Work can only be reviewed on the task's own sources, so nothing else is read. */
	private async input(id: string) {
		const { task } = await this.options.current();
		const input = task.inputs.find((item) => item.id === id);
		if (!input) throw new GeologyError("source_not_supplied");
		return input;
	}

	/** Write the work for a finding. The same words and sources always give the same work, so the review can
	 * derive it again and refuse any other. */
	async draft(taskRef: ExactRef, words: unknown, revision: string, who: SourcePrincipal, signal?: AbortSignal) {
		const finding = findingSchema.parse(words);
		const before = await this.options.current();
		const { task } = before;
		if (!sameRef(taskRef, task)) throw new GeologyError("revision_mismatch");
		const read: FetchedSource[] = [];
		for (const input of task.inputs) read.push(await this.options.fetchSource(input, who, "export", signal));
		const source = read.find(({ artifact }) => artifact.evidence.id === finding.dataSource);
		if (!source) throw new GeologyError("source_not_supplied");
		const work = this.work(task, finding, revision, read, await this.facts(source, who, signal));
		if (!(await this.options.contentGuard(reviewJson({ work, finding })))) throw new GeologyError("unsafe_content");
		if (reviewJson(before) !== reviewJson(await this.options.current())) throw new GeologyError("revision_mismatch");
		return { work, finding, sourceArtifacts: read.map(({ artifact }) => artifact) };
	}

	private work(
		{ scope, revision: taskRevision, inputs }: TaskAssignment,
		finding: z.infer<typeof findingSchema>,
		revision: string,
		read: FetchedSource[],
		facts: Finding[],
	) {
		const evidenceIds = [finding.dataSource];
		const assumptions = [
			OWN_WORDS,
			...finding.assumptions.map((statement, index) => ({ id: `assumption.${index + 1}`, statement })),
		].map((assumption) => ({ ...assumption, evidenceIds }));
		const identity = createHash("sha256").update(reviewJson(scope)).digest("hex");
		const work = validateContract({
			contractVersion: "0.1.0",
			kind: "work-product",
			scope,
			taskRevision,
			artifact: {
				id: `work.geology.${identity}`,
				revision,
				uri: `urn:shaleyeah:geology:${identity}:${encodeURIComponent(revision)}`,
			},
			status: "ready_for_review",
			inputs,
			evidence: read.map(({ artifact }) => artifact.evidence),
			findings: [
				{
					id: "finding.statement",
					basis: "assumed",
					value: finding.title,
					unit: "not_applicable",
					evidenceIds,
					assumptionIds: assumptions.map(({ id }) => id),
				},
				...facts,
			],
			assumptions,
			uncertainty: finding.uncertainty,
			confidence: finding.confidence,
			blockers: [],
			review: { status: "unreviewed", decisionRefs: [] },
		});
		if (work.kind !== "work-product") throw new GeologyError("invalid_draft");
		return work;
	}

	/** What the source itself shows, and for a log also what it cannot show. */
	private async facts(source: FetchedSource, who: SourcePrincipal, signal?: AbortSignal): Promise<Finding[]> {
		const measured = (id: string, value: number, unit: string): Finding => ({
			id: `finding.${id}`,
			basis: "measured",
			value,
			unit,
			evidenceIds: [source.artifact.evidence.id],
			assumptionIds: [],
		});
		if (source.artifact.format !== "las") {
			const { layers } = await this.describe(source, who, signal);
			return [measured("layers", layers.length, "layers")];
		}
		const { input, unknowns } = await this.parse(source, who, async (file) => reviewLAS(parseLASFile(file)), signal);
		return [
			measured("depth.start", input.index.start, input.index.unit),
			measured("depth.stop", input.index.stop, input.index.unit),
			...unknowns.map(
				({ field, reason }): Finding => ({
					// A contract ID has no capitals: netPay becomes net-pay.
					id: `finding.${field.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`,
					basis: "unknown",
					value: null,
					unit: "not_applicable",
					reason,
					evidenceIds: [],
					assumptionIds: [],
				}),
			),
		];
	}
}
