import { createHash } from "node:crypto";
import type { SourcePrincipal } from "@shaleyeah/connectors";
import { validateContract } from "@shaleyeah/contracts";
import {
	type BoundSource,
	exactRefSchema,
	reviewJson,
	type SourceUse,
	sameRef,
	type TaskSourceOptions,
	TaskSourceService,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { calculateJointRisk, jointScenariosSchema, parseJointRiskInputs, riskBlockers } from "./joint-scenarios.js";
import { describeObservations } from "./observed-evidence.js";

const scenariosSchema = z
	.object({ version: z.literal("0.1.0"), models: z.array(jointScenariosSchema).min(1).max(32) })
	.strict();
/** The settings that name the risk register, the policy and the declared scenarios. */
export const references = ["registerSourceRef", "policySourceRef", "scenariosSourceRef"] as const;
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

type Appraisal = ReturnType<typeof calculateJointRisk>;
/** The figures of one model that people compare. The full appraisal has many more. */
function keyFigures({ summary }: Appraisal) {
	const { expectedLoss, lossQuantiles, probabilityLossAtOrAbove } = summary;
	return { expectedLoss, ...lossQuantiles, probabilityLossAtOrAbove };
}
/** Without the noise of binary fractions: 0.15 minus 0.05 is 0.1. */
const difference = (value: number, other: number) => Number((value - other).toPrecision(12));

type Packet = Awaited<ReturnType<RiskAssessmentService["load"]>>;

/** Appraises the operator's declared scenarios. `joint-scenarios.ts` does the arithmetic. */
export class RiskAssessmentService extends TaskSourceService<(typeof references)[number]> {
	constructor(options: TaskSourceOptions) {
		super(options, {
			references,
			maxSources: MAX_SOURCES,
			formats: ["json", "csv"],
			scopes: ["risk:read", "source:read"],
			refuse: (code) => new RiskAssessmentError(code),
		});
	}
	private async load(reference: unknown, who: SourcePrincipal, operation: SourceUse, signal?: AbortSignal) {
		const packet = await this.sources.load(reference, who, operation, signal);
		const { config, snapshots } = packet;
		const content = (name: (typeof references)[number]) => this.sources.json(this.sources.named(packet, name));
		const { models } = scenariosSchema.parse(content("scenariosSourceRef"));
		if (new Set(models.map((m) => m.modelRef.id)).size !== models.length) deny("duplicate_model");
		const parsed = models.map((model) =>
			parseJointRiskInputs(content("registerSourceRef"), content("policySourceRef"), model),
		);
		const { register, policy } = parsed[0];
		const evidence = snapshots.filter(
			({ source }) => !references.some((name) => sameRef(source.artifact, config[name])),
		);
		// A risk may not rest on another revision of a source than the one that the reviewer sees.
		for (const cited of register.entries.flatMap((entry) => entry.evidenceRefs))
			if (evidence.some(({ source: { artifact } }) => artifact.id === cited.id && artifact.revision !== cited.revision))
				deny("evidence_revision_mismatch");
		const { units } = this.sources.named(packet, "scenariosSourceRef").source;
		const declared = { field: "models.states.residualLoss", unit: register.currency, origin: "operator-declared" };
		if (!units.some((unit) => reviewJson(unit) === reviewJson(declared))) deny("unit_mismatch");
		return { ...packet, evidence, register, policy, models: parsed.map((p) => p.model) };
	}
	/** An ID is enough: the task binds the exact scenarios file, and each model in it has its own ID. */
	private calculation(packet: Packet, modelId: unknown) {
		const model = packet.models.find((m) => m.modelRef.id === exactRefSchema.shape.id.parse(modelId));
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
		return this.sources.deliver(
			packet,
			{
				...this.sources.provenance(packet),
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
		return this.sources.deliver(
			packet,
			{ ...this.sources.provenance(packet), risk: this.calculation(packet, modelId) },
			signal,
		);
	}
	async compare(reference: unknown, modelIds: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const ids = z.array(exactRefSchema.shape.id).min(1).max(32).parse(modelIds);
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
		return this.sources.deliver(
			packet,
			{
				...this.sources.provenance(packet),
				comparison,
				analyses,
				reviewStatus: "unreviewed",
				riskAccepted: false,
			},
			signal,
		);
	}
	async draft(reference: unknown, modelId: unknown, revision: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const workRevision = exactRefSchema.shape.revision.parse(revision),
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
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), work, risk }, signal);
	}
}
