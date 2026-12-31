import type { SourcePrincipal } from "@shaleyeah/connectors";
import {
	type BoundSource,
	draftedWork,
	exactRefSchema,
	reviewJson,
	type SourceUse,
	sameRef,
	type TaskSourceOptions,
	TaskSourceService,
} from "@shaleyeah/sdk";
import { z } from "zod";
import {
	calculateJointRisk,
	type JointModel,
	jointScenariosSchema,
	parseJointRiskInputs,
	riskBlockers,
} from "./joint-scenarios.js";
import { describeObservations } from "./observed-evidence.js";

const scenariosSchema = z
	.object({ version: z.literal("0.1.0"), models: z.array(jointScenariosSchema).min(1).max(32) })
	.strict();
/** The settings that name the risk register, the policy and the declared scenarios. */
export const references = ["registerSourceRef", "policySourceRef", "scenariosSourceRef"] as const;
/** A safe refusal: the code, or in words what the caller may know to correct the call. Never a path, a credential or a source value. */
export class RiskAssessmentError extends Error {
	constructor(
		public readonly code: string,
		help?: string,
	) {
		super(help ?? `Risk assessment blocked: ${code}`);
	}
}
function deny(code: string, help?: string): never {
	throw new RiskAssessmentError(code, help);
}
/** The register, the policy and the scenarios, and up to 13 tables or documents of evidence. */
const MAX_SOURCES = 16;

const namesOf = (models: JointModel[]) => models.map(({ modelRef }) => modelRef.id);

type Packet = Awaited<ReturnType<RiskAssessmentService["load"]>>;

/** Appraises the operator's declared scenarios. `joint-scenarios.ts` does the arithmetic. */
export class RiskAssessmentService extends TaskSourceService<(typeof references)[number]> {
	constructor(options: TaskSourceOptions) {
		super(options, {
			references,
			maxSources: MAX_SOURCES,
			formats: ["json", "csv"],
			scopes: ["risk:read", "source:read"],
			refuse: (code, help) => new RiskAssessmentError(code, help),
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
	/** An ID is enough: the task binds the exact scenarios file, and each model in it has its own ID. The outcomes stand beside the
	 * appraisal, because it holds only what was calculated from them. */
	private calculation({ models, register, policy }: Packet, modelId: unknown) {
		// Any name, so that a wrong one is answered with the declared ones. After a bare code, a model asked the person for the IDs.
		const name = z.string().min(1).max(128).parse(modelId);
		const model = models.find(({ modelRef }) => modelRef.id === name);
		if (!model)
			deny(
				"wrong_model_name",
				`Call again with the exact name. These models are declared: ${namesOf(models).join(", ")}`,
			);
		return { risk: calculateJointRisk(register, policy, model), states: model.states };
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
				register: packet.register.entries.map((entry) => ({
					...entry,
					...this.namedEvidence(packet, entry.evidenceRefs),
				})),
				registerSource: packet.config.registerSourceRef.id,
				observedEvidence: packet.evidence.map(({ source, text }) => describeObservations(source, text)),
				policy: packet.policy,
				analyses: namesOf(packet.models).map((name) => this.calculation(packet, name)),
				reviewStatus: "unreviewed",
				riskAccepted: false,
			},
			signal,
		);
	}
	/** Without `modelIds`, every declared model. */
	async compare(reference: unknown, modelIds: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		const ids = z
			.array(z.string())
			.min(1)
			.max(32)
			.parse(modelIds ?? namesOf(packet.models));
		if (new Set(ids).size !== ids.length) deny("duplicate_model");
		const analyses = ids.map((id) => this.calculation(packet, id));
		return this.sources.deliver(
			packet,
			{
				...this.sources.provenance(packet),
				analyses,
				policy: packet.policy,
				register: packet.register.entries,
				reviewStatus: "unreviewed",
				riskAccepted: false,
			},
			signal,
		);
	}
	async draft(reference: unknown, modelId: unknown, revision: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const workRevision = exactRefSchema.shape.revision.parse(revision),
			packet = await this.load(reference, who, "export", signal);
		const { risk } = this.calculation(packet, modelId),
			// The loss comes from the operator's three files alone. Observed events support the register, not a number.
			evidenceIds = packet.snapshots.filter((s) => !packet.evidence.includes(s)).map((s) => s.source.evidence.id);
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
		const work = draftedWork({
			subject: "risk",
			task: packet.config.task,
			revision: workRevision,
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
		});
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), work, risk }, signal);
	}
}
