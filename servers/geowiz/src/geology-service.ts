/** What Geowiz does with the sources of one task: it reads only those, measures them, and writes the work that
 * a reviewer sees. The Geologist adds its own words. It never supplies a measurement or evidence. */
import type { ConnectorRuntime, FetchedSource, SourcePrincipal } from "@shaleyeah/connectors";
import type { TaskAssignment, WorkProduct } from "@shaleyeah/contracts";
import { draftedWork, exactRefSchema, reviewJson, type SourceUse, sameRef, unmeasuredNumbers } from "@shaleyeah/sdk";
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
	constructor(
		public readonly code: string,
		message = `Geology work blocked: ${code}`,
	) {
		super(message);
		this.name = "GeologyError";
	}
}

/** Named in a refusal at most. A task with more sources has them in its record. */
const MOST_NAMED = 12;
const MOST_NUMBERS = 20;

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

/** Tells the reviewer which numbers the writer brought along. It stops nothing: a number can come from the person's question. */
function unmeasured({ title, summary }: z.infer<typeof findingSchema>, shown: string): string[] {
	const numbers = unmeasuredNumbers(`${title}\n${summary}`, shown);
	const more = numbers.length > MOST_NUMBERS ? ` and ${numbers.length - MOST_NUMBERS} more` : "";
	return numbers.length
		? [
				`These numbers in the title or the summary stand in no measurement of the source: ${numbers.slice(0, MOST_NUMBERS).join(", ")}${more}.`,
			]
		: [];
}

export class GeologyService {
	constructor(private readonly options: GeologyServiceOptions) {}

	/** Read a source by its ID, its address in the task, or its configured location. A path can name nothing else. */
	async readPath(name: string, who: SourcePrincipal, signal?: AbortSignal) {
		const { task } = await this.options.current();
		const input = task.inputs.find(({ id, uri }) => name === id || name === uri);
		return this.readById(input?.id ?? this.located(name), who, signal);
	}
	/** The ID behind a configured location. Any other name stays as it is, and is refused as unknown. */
	private located(location: string) {
		try {
			return this.options.sources.requestForPath(location).sourceRef.id;
		} catch {
			return location;
		}
	}
	async readById(id: string, who: SourcePrincipal, signal?: AbortSignal) {
		return this.options.fetchSource(await this.input(id, who, signal), who, "read", signal);
	}
	/** Says which sources this caller can read right now, and nothing about any other. A model that was only told
	 * "not supplied" took a mistyped name for missing data, and said so to the person. */
	private async unknown(task: TaskAssignment, who: SourcePrincipal, signal?: AbortSignal) {
		const readable = (await this.options.sources.permitted(who, signal))
			.filter(({ id }) => task.inputs.some((input) => input.id === id))
			.slice(0, MOST_NAMED)
			.map(({ id, format }) => `${id} (${format})`);
		const there = readable.length ? ` These are there and can be read, by their ID: ${readable.join(", ")}.` : "";
		return new GeologyError("unknown_source", `Geowiz knows no source of this task by that name.${there}`);
	}
	/** Give a parser a private copy of exactly the bytes that were read. */
	parse<T>(source: FetchedSource, who: SourcePrincipal, run: (file: string) => Promise<T>, signal?: AbortSignal) {
		return this.options.sources.withSnapshot(source, who, run, signal);
	}
	describe(source: FetchedSource, who: SourcePrincipal, signal?: AbortSignal) {
		return this.options.sources.describe(source, who, signal);
	}
	async health(id: string, who: SourcePrincipal, signal?: AbortSignal) {
		await this.input(id, who, signal);
		const { sources } = this.options;
		return sources.health({ ...sources.request(id), operation: "health" }, who, signal);
	}

	/** Confirm an exact source of the task without its content. */
	async sourceMetadata(reference: ExactRef, operation: SourceUse, who: SourcePrincipal, signal?: AbortSignal) {
		if (!sameRef(await this.input(reference.id, who, signal), reference)) throw new GeologyError("revision_mismatch");
		const { artifact } = await this.options.fetchSource(reference, who, operation, signal);
		return { sourceArtifact: artifact, operation };
	}
	/** What the review stores beside the work, so that a reviewer sees the exact source. */
	async reviewSource(id: string, who: SourcePrincipal, signal?: AbortSignal) {
		return this.options.fetchSource(await this.input(id, who, signal), who, "export", signal);
	}
	/** Work can only be reviewed on the task's own sources, so nothing else is read. */
	private async input(id: string, who: SourcePrincipal, signal?: AbortSignal) {
		const { task } = await this.options.current();
		const input = task.inputs.find((item) => item.id === id);
		if (!input) throw await this.unknown(task, who, signal);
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
		if (!source) throw await this.unknown(task, who, signal);
		const { facts, shown } = await this.facts(source, who, signal);
		const assumed = [...unmeasured(finding, shown), ...finding.assumptions];
		const work = this.work(task, { ...finding, assumptions: assumed }, revision, read, facts);
		if (!(await this.options.contentGuard(reviewJson({ work, finding })))) throw new GeologyError("unsafe_content");
		if (reviewJson(before) !== reviewJson(await this.options.current())) throw new GeologyError("revision_mismatch");
		return { work, finding, sourceArtifacts: read.map(({ artifact }) => artifact) };
	}

	private work(
		task: TaskAssignment,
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
		const work = draftedWork({
			subject: "geology",
			task,
			revision,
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
		});
		return work;
	}

	/** What the source itself shows, and for a log also what it cannot show. `shown` is everything that was measured in it. */
	private async facts(
		source: FetchedSource,
		who: SourcePrincipal,
		signal?: AbortSignal,
	): Promise<{ facts: Finding[]; shown: string }> {
		const measured = (id: string, value: number, unit: string): Finding => ({
			id: `finding.${id}`,
			basis: "measured",
			value,
			unit,
			evidenceIds: [source.artifact.evidence.id],
			assumptionIds: [],
		});
		// Never the time of this read: the review writes the same work again later, and compares it.
		const { asOf } = source.artifact.evidence;
		if (source.artifact.format !== "las") {
			const { layers } = await this.describe(source, who, signal);
			return {
				facts: [measured("layers", layers.length, "layers")],
				shown: JSON.stringify([layers.length, layers, asOf]),
			};
		}
		const review = await this.parse(source, who, async (file) => reviewLAS(parseLASFile(file)), signal);
		// The digits of a hash measure nothing.
		const {
			revision: _hash,
			input: { contentHash: _bytes, ...input },
			...measurements
		} = review;
		const { unknowns, observations } = measurements;
		const facts = [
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
		return { facts, shown: JSON.stringify([observations.length, input, measurements, asOf]) };
	}
}
