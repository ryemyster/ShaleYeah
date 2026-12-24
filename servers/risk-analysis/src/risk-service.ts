import { createHash } from "node:crypto";
import type { FetchedSource, SourcePrincipal } from "@shaleyeah/connectors";
import { validateContract } from "@shaleyeah/contracts";
import { type BoundSource, type BoundSourceReader, createBoundSourceReader, reviewJson } from "@shaleyeah/sdk";
import { z } from "zod";
import {
	calculateJointRisk,
	jointScenariosSchema,
	parseJointRiskInputs,
	riskBlockers,
	riskRefSchema,
} from "./joint-scenarios.js";
import { describeObservations } from "./observed-evidence.js";

export { riskRefSchema } from "./joint-scenarios.js";

const scenariosSchema = z
	.object({ version: z.literal("0.1.0"), models: z.array(jointScenariosSchema).min(1).max(32) })
	.strict();
const configSchema = z
	.object({
		task: z.unknown(),
		authorityRevision: z.string().regex(/^[a-f0-9]{64}$/),
		registerSourceRef: riskRefSchema,
		policySourceRef: riskRefSchema,
		scenariosSourceRef: riskRefSchema,
	})
	.strict();
export interface RiskAssessmentOptions {
	current: () => Promise<unknown>;
	fetchSource: (
		reference: { id: string; revision: string },
		who: SourcePrincipal,
		operation: "read" | "export",
		signal?: AbortSignal,
	) => Promise<FetchedSource>;
	contentGuard: (text: string) => Promise<boolean>;
	maxSourceAgeSeconds: number;
	clock?: () => Date;
}
export class RiskAssessmentError extends Error {
	constructor(public readonly code: string) {
		super(`Risk assessment blocked: ${code}`);
	}
}
function deny(code: string): never {
	throw new RiskAssessmentError(code);
}
/** The register, the policy and the scenarios, and up to 13 tables or documents of evidence. */
const MAX_SOURCES = 16;
const same = (a: unknown, b: unknown) => reviewJson(a) === reviewJson(b);
const sameRef = (a: { id: string; revision: string }, b: { id: string; revision: string }) =>
	a.id === b.id && a.revision === b.revision;
const parse = (text: string): unknown => {
	try {
		return JSON.parse(text);
	} catch {
		return deny("invalid_content");
	}
};

type Appraisal = ReturnType<typeof calculateJointRisk>;
/** The figures of one model that people compare. The full appraisal has many more. */
function keyFigures({ summary }: Appraisal) {
	const { expectedLoss, lossQuantiles, probabilityLossAtOrAbove } = summary;
	return { expectedLoss, ...lossQuantiles, probabilityLossAtOrAbove };
}
/** Without the noise of binary fractions: 0.15 minus 0.05 is 0.1. */
const difference = (value: number, other: number) => Number((value - other).toPrecision(12));

/** Current exact source truth. The executing review adapter rederives the same work before approval/save. */
export class RiskAssessmentService {
	private readonly readBound: BoundSourceReader;
	constructor(private readonly options: RiskAssessmentOptions) {
		if (
			!Number.isSafeInteger(options.maxSourceAgeSeconds) ||
			options.maxSourceAgeSeconds < 1 ||
			options.maxSourceAgeSeconds > 31536000 ||
			[options.current, options.fetchSource, options.contentGuard].some((fn) => typeof fn !== "function")
		)
			deny("configuration");
		this.readBound = createBoundSourceReader({
			...options,
			formats: ["json", "csv"],
			scopes: ["risk:read", "source:read"],
			refuse: (code) => new RiskAssessmentError(code),
		});
	}
	private fresh(asOf: string) {
		const now = (this.options.clock?.() ?? new Date()).getTime(),
			age = now - Date.parse(asOf);
		if (!Number.isFinite(age) || age < 0 || age > this.options.maxSourceAgeSeconds * 1000) deny("stale_source");
	}
	private async configuration() {
		const config = configSchema.parse(structuredClone(await this.options.current()));
		const task = validateContract(config.task);
		if (task.kind !== "task-assignment" || ["completed", "cancelled", "failed"].includes(task.status))
			deny("task_unavailable");
		const refs = [config.registerSourceRef, config.policySourceRef, config.scenariosSourceRef];
		if (
			task.inputs.length < 3 ||
			task.inputs.length > MAX_SOURCES ||
			new Set(task.inputs.map((i) => i.id)).size !== task.inputs.length ||
			new Set(refs.map((r) => r.id)).size !== 3 ||
			refs.some((r) => !task.inputs.some((i) => sameRef(i, r)))
		)
			deny("source_binding_mismatch");
		return { ...config, task };
	}
	private async assertCurrent(
		config: Awaited<ReturnType<RiskAssessmentService["configuration"]>>,
		signal?: AbortSignal,
	) {
		if (!same(config, await this.configuration())) deny("revision_mismatch");
		if (signal?.aborted) deny("cancelled");
	}
	private async load(reference: unknown, who: SourcePrincipal, operation: "read" | "export", signal?: AbortSignal) {
		const ref = riskRefSchema.parse(reference),
			config = await this.configuration();
		if (!sameRef(ref, config.task)) deny("revision_mismatch");
		const snapshots: BoundSource[] = [];
		let size = 0;
		for (const input of config.task.inputs) {
			const snapshot = await this.readBound(input, config.task, who, operation, signal);
			if ((size += snapshot.bytes.byteLength) > 8_000_000) deny("source_limit");
			snapshots.push(snapshot);
		}
		const snapshot = (ref: { id: string; revision: string }) => snapshots.find((s) => sameRef(s.source.artifact, ref))!;
		const registerInput = parse(snapshot(config.registerSourceRef).text),
			policyInput = parse(snapshot(config.policySourceRef).text);
		const scenarios = scenariosSchema.parse(parse(snapshot(config.scenariosSourceRef).text));
		if (new Set(scenarios.models.map((m) => m.modelRef.id)).size !== scenarios.models.length) deny("duplicate_model");
		const parsed = scenarios.models.map((model) => parseJointRiskInputs(registerInput, policyInput, model));
		const { register, policy } = parsed[0];
		const required = [config.registerSourceRef, config.policySourceRef, config.scenariosSourceRef];
		const evidence = snapshots.filter((s) => !required.some((ref) => sameRef(s.source.artifact, ref)));
		// A risk may not rest on another revision of a source than the one that the reviewer sees.
		for (const cited of register.entries.flatMap((entry) => entry.evidenceRefs))
			if (evidence.some(({ source: { artifact } }) => artifact.id === cited.id && artifact.revision !== cited.revision))
				deny("evidence_revision_mismatch");
		if (
			!snapshot(config.scenariosSourceRef).source.units.some(
				(unit) =>
					unit.field === "models.states.residualLoss" &&
					unit.unit === register.currency &&
					unit.origin === "operator-declared",
			)
		)
			deny("unit_mismatch");
		await this.assertCurrent(config, signal);
		return { config, snapshots, evidence, register, policy, models: parsed.map((p) => p.model) };
	}
	private publicPacket(packet: Awaited<ReturnType<RiskAssessmentService["load"]>>) {
		return {
			taskRef: { id: packet.config.task.id, revision: packet.config.task.revision },
			sourceArtifact: packet.snapshots.find((s) => sameRef(s.source.artifact, packet.config.registerSourceRef))!.source,
			sourceArtifacts: packet.snapshots.map((s) => s.source),
		};
	}
	private async deliver<T>(
		packet: Awaited<ReturnType<RiskAssessmentService["load"]>>,
		result: T,
		signal?: AbortSignal,
	) {
		if (!(await this.options.contentGuard(reviewJson(result)))) deny("unsafe_content");
		await this.assertCurrent(packet.config, signal);
		for (const snapshot of packet.snapshots) this.fresh(snapshot.source.evidence.asOf);
		return result;
	}
	/** An ID is enough: the task binds the exact scenarios file, and each model in it has its own ID. */
	private calculation(packet: Awaited<ReturnType<RiskAssessmentService["load"]>>, modelId: unknown) {
		const model = packet.models.find((m) => m.modelRef.id === riskRefSchema.shape.id.parse(modelId));
		if (!model) deny("model_unavailable");
		return calculateJointRisk(packet.register, packet.policy, model);
	}
	/** The operator names most evidence without supplying it. Only what is supplied is given as a reference to read. */
	private namedEvidence(packet: { evidence: BoundSource[] }, references: { id: string; revision: string }[]) {
		const supplied = references.filter((ref) => packet.evidence.some((s) => sameRef(s.source.artifact, ref)));
		const onlyNamed = references.filter((ref) => !supplied.includes(ref));
		return {
			suppliedEvidence: supplied,
			evidenceSeenByOperatorOnly: onlyNamed.map(({ id, revision }) => `${id}, version ${revision}`),
		};
	}
	async inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		return this.deliver(
			packet,
			{
				...this.publicPacket(packet),
				register: {
					entryCount: packet.register.entries.length,
					currency: packet.register.currency,
					horizon: packet.register.horizon,
					entries: packet.register.entries.map((e) => ({
						riskRef: e.riskRef,
						category: e.category,
						evidenceState: e.evidenceState,
						severity: e.severity,
						...this.namedEvidence(packet, e.evidenceRefs),
					})),
				},
				observedEvidence: packet.evidence.map(({ source, text }) => describeObservations(source, text)),
				policy: packet.policy,
				models: packet.models.map((m) => ({
					modelRef: m.modelRef,
					method: m.method,
					stateCount: m.states.length,
					totalWeight: m.totalWeight,
				})),
				reviewStatus: "unreviewed",
				riskAccepted: false,
			},
			signal,
		);
	}
	async calculate(reference: unknown, modelId: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		return this.deliver(packet, { ...this.publicPacket(packet), risk: this.calculation(packet, modelId) }, signal);
	}
	async compare(reference: unknown, modelIds: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const ids = z.array(riskRefSchema.shape.id).min(1).max(32).parse(modelIds);
		if (new Set(ids).size !== ids.length) deny("duplicate_model");
		const packet = await this.load(reference, who, "read", signal);
		const analyses = ids.map((id) => this.calculation(packet, id));
		const first = keyFigures(analyses[0]);
		const comparison = analyses.map((analysis, index) => {
			const { definition, limitations, coverage } = analysis;
			const figures = keyFigures(analysis);
			const names = Object.keys(figures) as (keyof typeof figures)[];
			return {
				modelRef: definition.modelRef,
				...figures,
				lossThreshold: definition.lossThreshold,
				currency: definition.currency,
				exceeded: riskBlockers(coverage, packet.policy),
				limitations,
				/** So that nobody has to subtract. */
				minusFirstModel:
					index === 0 ? null : Object.fromEntries(names.map((name) => [name, difference(figures[name], first[name])])),
			};
		});
		return this.deliver(
			packet,
			{
				...this.publicPacket(packet),
				comparison,
				analyses,
				reviewStatus: "unreviewed",
				riskAccepted: false,
			},
			signal,
		);
	}
	async draft(reference: unknown, modelId: unknown, revision: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const workRevision = riskRefSchema.shape.revision.parse(revision),
			packet = await this.load(reference, who, "export", signal);
		const risk = this.calculation(packet, modelId),
			// The loss comes from the operator's three files alone. Observed events support the register, not a number.
			evidenceIds = packet.snapshots.filter((s) => !packet.evidence.includes(s)).map((s) => s.source.evidence.id);
		const identity = createHash("sha256").update(reviewJson(packet.config.task.scope)).digest("hex");
		const assumptionId = `${risk.definition.modelRef.id}.basis`;
		const blockers = riskBlockers(risk.coverage, packet.policy).map((message) => ({
			code:
				message === "conflicting-evidence"
					? "conflicting_evidence"
					: message.endsWith("-limit")
						? "approval_required"
						: "missing_input",
			message,
			references: [],
		}));
		const work = validateContract({
			contractVersion: "0.1.0",
			kind: "work-product",
			scope: packet.config.task.scope,
			taskRevision: packet.config.task.revision,
			artifact: {
				id: `work.risk.${identity}`,
				revision: workRevision,
				uri: `urn:shaleyeah:risk:${identity}:${encodeURIComponent(workRevision)}`,
			},
			status: blockers.length ? "blocked" : "ready_for_review",
			inputs: packet.config.task.inputs,
			evidence: packet.snapshots.map((s) => s.source.evidence),
			findings: [
				{
					id: `${risk.definition.modelRef.id}.expected-loss`,
					basis: "assumed",
					value: risk.summary.expectedLoss,
					unit: risk.definition.currency,
					evidenceIds,
					assumptionIds: [assumptionId],
				},
			],
			assumptions: [
				{
					id: assumptionId,
					statement: `Complete declared joint scenarios; ${risk.definition.quantileConvention}. Probabilities and losses are assumptions; no field calibration. Full dependence basis and ${risk.limitations.length} limitations remain in the risk packet and exact source inputs.`,
					evidenceIds,
				},
			],
			uncertainty:
				"Conditional scenario appraisal, not calibrated field probabilities, NPV/IRR, compliance certification or investment approval. A separate enrolled human owns residual risk acceptance.",
			blockers,
			review: { status: "unreviewed", decisionRefs: [] },
		});
		if (work.kind !== "work-product") deny("invalid_work");
		return this.deliver(packet, { ...this.publicPacket(packet), work, risk }, signal);
	}
	private async source(reference: unknown, operation: "read" | "export", who: SourcePrincipal, signal?: AbortSignal) {
		const ref = riskRefSchema.parse(reference),
			config = await this.configuration();
		const input = config.task.inputs.find((i) => sameRef(i, ref));
		if (!input) deny("source_not_supplied");
		const snapshot = await this.readBound(input, config.task, who, operation, signal);
		await this.assertCurrent(config, signal);
		this.fresh(snapshot.source.evidence.asOf);
		return snapshot;
	}
	async readSource(reference: unknown, who: SourcePrincipal, offset = 0, maxChars = 16000, signal?: AbortSignal) {
		if (
			!Number.isSafeInteger(offset) ||
			offset < 0 ||
			!Number.isSafeInteger(maxChars) ||
			maxChars < 1 ||
			maxChars > 32000
		)
			deny("invalid_pagination");
		const snapshot = await this.source(reference, "read", who, signal);
		return {
			sourceArtifact: snapshot.source,
			text: snapshot.text.slice(offset, offset + maxChars),
			offset,
			nextOffset: offset + maxChars < snapshot.text.length ? offset + maxChars : null,
		};
	}
	async sourceMetadata(reference: unknown, operation: "read" | "export", who: SourcePrincipal, signal?: AbortSignal) {
		return { sourceArtifact: (await this.source(reference, operation, who, signal)).source, operation };
	}
	async reviewSource(id: string, who: SourcePrincipal, signal?: AbortSignal) {
		const config = await this.configuration(),
			input = config.task.inputs.find((i) => i.id === id);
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
