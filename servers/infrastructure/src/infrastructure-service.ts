import { createHash } from "node:crypto";
import type { SourcePrincipal } from "@shaleyeah/connectors";
import {
	draftedWork,
	type EvidencePacket,
	EvidencePacketService,
	reviewJson,
	type TaskSourceOptions,
	withDecimals,
	workIdentity,
} from "@shaleyeah/sdk";
import { z } from "zod";
import {
	buildInfrastructurePacket,
	infrastructureDraftSchema,
	parseInfrastructureInputs,
	reconcileInfrastructure,
} from "./infrastructure-packet.js";

/** The settings that name the plan, the documents and the policy. */
export const references = ["planSourceRef", "corpusSourceRef", "policySourceRef"] as const;
const CAPACITY = {
	contracted: "unknown",
	contractedMeaning:
		"Whether anybody may use this capacity, and whether a connection exists, is not known. Available is what the operator declared.",
} as const;
/** Stands next to the values of a view: what a reader could take them for, and what they do not show. */
const MEANINGS = {
	pipeline: {
		...CAPACITY,
		routeIsClear: "unknown",
		routeMeaning: "A layer that covers the site shows no route and no right of way.",
	},
	facilities: CAPACITY,
	costs: {
		projectCost: "unknown",
		projectCostMeaning: "What the project costs is not known. Each total adds only the supplied quotes.",
	},
	compliance: {
		permitsGranted: "unknown",
		permitsMeaning: "A state is what the source reports. It shows no granted permit, and not which law applies.",
	},
} as const;
/** A small model took a public pipeline that starts at "A" for one that option A connects to. */
const PUBLIC_RECORDS_MEANING =
	"Each public record is a pipeline that an agency lists. It is linked to no option here, also if the names look alike, and nothing here says whether it can be used.";
type SourceName = (typeof references)[number];
type Inputs = ReturnType<typeof parseInfrastructureInputs>;
type Packet = EvidencePacket<SourceName, Inputs>;

export class InfrastructureServiceError extends Error {
	constructor(
		public readonly code: string,
		/** Which part is meant: its number, or the names of the task's own sections. Never a value or a path. */
		where = "",
	) {
		super(`Infrastructure source work blocked: ${code}${where && ` (${where})`}`);
	}
}

/** The work and the packet that a reviewer sees. */
interface Drafted {
	sourceArtifacts: Packet["snapshots"][number]["source"][];
	work: ReturnType<typeof draftedWork>;
	infrastructure: ReturnType<typeof buildInfrastructurePacket>;
}

/** Current source bytes and read/export rights precede every useful Infrastructure result. */
export class InfrastructurePacketService extends EvidencePacketService<SourceName, Inputs, Drafted> {
	constructor(options: TaskSourceOptions) {
		super(options, {
			references,
			documents: "corpusSourceRef",
			readScope: "infrastructure:read",
			parse: (content) =>
				parseInfrastructureInputs(content("planSourceRef"), content("corpusSourceRef"), content("policySourceRef")),
			refuse: (code, where) => new InfrastructureServiceError(code, where),
		});
	}
	inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const shown = ({ plan, policy }: Inputs) => ({ plan, policy, publicRecordsMeaning: PUBLIC_RECORDS_MEANING });
		return this.overview(reference, who, shown, signal);
	}
	async calculate(reference: unknown, view: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const selected = z.enum(["pipeline", "facilities", "costs", "compliance"]).parse(view);
		const packet = await this.load(reference, who, "read", signal);
		const infrastructure = reconcileInfrastructure(packet.plan, packet.corpus, packet.policy);
		const { options, ...common } = infrastructure;
		const rows = options.map((option) => {
			const identity = { optionRef: option.optionRef, label: option.label };
			if (selected === "pipeline")
				return {
					...identity,
					capacities: option.capacities.filter((row) => row.kind === "pipeline"),
					geography: option.geography,
				};
			if (selected === "facilities")
				return { ...identity, capacities: option.capacities.filter((row) => row.kind === "facility") };
			if (selected === "costs") return { ...identity, costs: option.costs };
			return { ...identity, requirements: option.requirements };
		});
		return this.sources.deliver(
			packet,
			{
				...this.sources.provenance(packet),
				view: selected,
				infrastructure: withDecimals({
					...common,
					publicRecordRefs: this.publicRecordRefs(packet),
					...MEANINGS[selected],
					options: rows,
				}),
			},
			signal,
		);
	}
	/** Every observation of this role is a quote and nothing else, so the server writes it from the words it finds. */
	protected override proposal(written: unknown, revision: string) {
		const { summary, observations } = infrastructureDraftSchema.parse(written);
		return (packet: Packet) => ({
			version: "0.1.0",
			summary,
			observations: observations.map(({ questionId, ...quotation }, index) => {
				const citation = this.locate(packet, quotation, `observation ${index + 1}`);
				const observationRef = { id: `observation.${index + 1}`, revision };
				return {
					observationRef,
					questionId,
					kind: "source_reported",
					statement: citation.quote,
					citations: [citation],
				};
			}),
		});
	}
	protected async drafted(packet: Packet, proposal: unknown, revision: string, signal?: AbortSignal) {
		const infrastructure = buildInfrastructurePacket(packet.plan, packet.corpus, packet.policy, proposal);
		const evidenceIds = this.evidenceIds(packet);
		const assumptionId = `assumption.infrastructure.${workIdentity(packet.config.task)}`;
		const finding = (key: unknown, value: string, unit: string, reason: string) => ({
			id: `finding.infrastructure.${createHash("sha256").update(reviewJson(key)).digest("hex")}`,
			basis: "assumed",
			value,
			unit,
			evidenceIds,
			assumptionIds: [assumptionId],
			reason,
		});
		const work = draftedWork({
			subject: "infrastructure",
			task: packet.config.task,
			revision,
			evidence: packet.snapshots.map(({ source }) => source.evidence),
			findings: [
				...infrastructure.options.flatMap((option) =>
					option.capacities.flatMap((row) =>
						row.headroomExact !== null && row.unit !== null
							? [
									finding(
										["available-headroom", option.optionRef, row.capacityRef],
										row.headroomExact,
										row.unit,
										"Exact available-capacity minus supplied peak-demand comparison for the declared stream/unit and operator scenario; no contracted service or engineering certification",
									),
								]
							: [],
					),
				),
				...infrastructure.options.flatMap((option) =>
					option.costs.total === null
						? []
						: [
								finding(
									["quoted-total", option.optionRef],
									option.costs.total,
									option.costs.currency,
									"Supplied required quote lines rounded half-up to cents then summed; declared covered scope only, with no procurement or capital authority",
								),
							],
				),
				...infrastructure.options.flatMap((option) =>
					option.requirements.map((row) =>
						finding(
							["requirement-status", option.optionRef, row.requirementRef],
							row.status,
							"source-reported-review-status",
							"Attributed requirement state; no independent jurisdiction, permit, ROW, commercial or safety determination",
						),
					),
				),
				...infrastructure.observations.map((row) =>
					finding(
						["observation", row.observationRef],
						row.statement,
						"source-reported-infrastructure-observation",
						"Literal attributed source excerpt with exact UTF-8 citation; unreviewed and not independently verified",
					),
				),
			],
			assumptions: [
				{
					id: assumptionId,
					statement:
						"Supplied project peaks, stream/units, available/rated capacities, declared layer CRS/extent/coverage, quotes and requirement states are operator-attested planning inputs. Exact comparisons are conditional on those inputs. Geographic checks compare declared extents only; quoted totals cover declared lines and do not establish independently verified complete project cost.",
					evidenceIds,
				},
			],
			uncertainty:
				"Private source-bound infrastructure constraints/options. Final route/layout, field/construction, procurement/capex, ROW/commercial, permit/safety/legal, publication and shared-memory authority require separate qualified decisions. No professional acceptance is established.",
			blockers: infrastructure.exceptions.map((exception) => ({
				code: /conflict|duplicate|mismatch|cycle|inconsistent/.test(exception.code)
					? "conflicting_evidence"
					: "missing_input",
				message: `Infrastructure input or proposed coverage requires fresh review: ${exception.code}`,
				references: [],
			})),
		});
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), work, infrastructure }, signal);
	}
}
