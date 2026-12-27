import { createHash } from "node:crypto";
import type { SourcePrincipal } from "@shaleyeah/connectors";
import {
	draftedWork,
	type EvidencePacket,
	EvidencePacketService,
	reviewJson,
	type TaskSourceOptions,
	workIdentity,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { buildDrillingPacket, parseDrillingInputs, reconcileDrilling } from "./drilling-packet.js";

/** The settings that name the design, the documents and the policy. */
export const references = ["designSourceRef", "corpusSourceRef", "policySourceRef"] as const;
/** Stands next to the totals, because a sum of quoted lines looks like the cost of the well. */
const WELL_COST_MEANING =
	"What the well costs is not known. Each total adds only the lines that the policy requires and the operator had quoted. Everything else that a well needs is not in it.";
type SourceName = (typeof references)[number];
type Inputs = ReturnType<typeof parseDrillingInputs>;
type Packet = EvidencePacket<SourceName, Inputs>;

export class DrillingServiceError extends Error {
	constructor(
		public readonly code: string,
		/** Which part is meant. Only numbers that the caller gave, never a value or a path. */
		where = "",
	) {
		super(`Drilling source work blocked: ${code}${where && ` (${where})`}`);
	}
}

/** The work and the packet that a reviewer sees. */
interface Drafted {
	sourceArtifacts: Packet["snapshots"][number]["source"][];
	work: ReturnType<typeof draftedWork>;
	drilling: ReturnType<typeof buildDrillingPacket>;
}

/** Current source bytes and read/export rights precede every useful Drilling result. */
export class DrillingPacketService extends EvidencePacketService<SourceName, Inputs, Drafted> {
	constructor(options: TaskSourceOptions) {
		super(options, {
			references,
			documents: "corpusSourceRef",
			readScope: "drilling:read",
			parse: (content) =>
				parseDrillingInputs(content("designSourceRef"), content("corpusSourceRef"), content("policySourceRef")),
			refuse: (code, where) => new DrillingServiceError(code, where),
		});
	}
	async inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		return this.sources.deliver(
			packet,
			{
				...this.sources.provenance(packet),
				design: packet.design,
				policy: packet.policy,
				...this.inventory(packet),
				reviewStatus: "unreviewed" as const,
				operationalApproval: false as const,
			},
			signal,
		);
	}
	async calculate(reference: unknown, view: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const selected = z.enum(["program", "costs", "risks"]).parse(view),
			packet = await this.load(reference, who, "read", signal),
			drilling = reconcileDrilling(packet.design, packet.corpus, packet.policy);
		const common = {
			version: drilling.version,
			designRef: drilling.designRef,
			wellRef: drilling.wellRef,
			formationRef: drilling.formationRef,
			asOfDate: drilling.asOfDate,
			basis: drilling.basis,
			status: drilling.status,
			reviewStatus: drilling.reviewStatus,
			operationalApproval: drilling.operationalApproval,
			professionalAcceptance: drilling.professionalAcceptance,
			coverage: drilling.coverage,
			exceptions: drilling.exceptions,
		};
		const fields =
			selected === "program"
				? {
						targetMdMetres: drilling.targetMdMetres,
						targetTvdMetres: drilling.targetTvdMetres,
						datumId: drilling.datumId,
						programs: drilling.programs,
					}
				: selected === "costs"
					? {
							wellCost: "unknown" as const,
							wellCostMeaning: WELL_COST_MEANING,
							costs: drilling.costs,
							schedules: drilling.schedules,
						}
					: { hazards: drilling.hazards, offsets: drilling.offsets };
		return this.sources.deliver(
			packet,
			{
				...this.sources.provenance(packet),
				view: selected,
				drilling: { ...common, publicRecordRefs: this.publicRecordRefs(packet), ...fields },
			},
			signal,
		);
	}
	protected async drafted(packet: Packet, proposal: unknown, revision: string, signal?: AbortSignal) {
		const drilling = buildDrillingPacket(packet.design, packet.corpus, packet.policy, proposal);
		const evidenceIds = this.evidenceIds(packet);
		const assumptionId = `assumption.drilling.${workIdentity(packet.config.task)}`;
		const finding = (key: unknown, value: string, unit: string, reason: string) => ({
			id: `finding.drilling.${createHash("sha256").update(reviewJson(key)).digest("hex")}`,
			basis: "assumed",
			value,
			unit,
			evidenceIds,
			assumptionIds: [assumptionId],
			reason,
		});
		const work = draftedWork({
			subject: "drilling",
			task: packet.config.task,
			revision,
			evidence: packet.snapshots.map(({ source }) => source.evidence),
			findings: [
				...drilling.costs
					.filter((row) => row.totalExact !== null)
					.map((row) =>
						finding(
							["quoted-cost", row.optionRef],
							row.totalExact!,
							row.currency,
							"Exact sum of supplied required quoted line amounts; not total well cost or an AFE",
						),
					),
				...drilling.schedules
					.filter((row) => row.totalDays !== null)
					.map((row) =>
						finding(
							["schedule", row.optionRef],
							row.totalDays!,
							"day",
							"Exact sum of supplied sequential phases; not an execution schedule or drilling-speed prediction",
						),
					),
				...drilling.observations.map((row) =>
					finding(
						["observation", row.observationRef],
						row.statement,
						"proposed-drilling-observation",
						`${row.kind}: unreviewed proposed analysis with exact evidence citations`,
					),
				),
			],
			assumptions: [
				{
					id: assumptionId,
					statement:
						"Supplied design/component references, offsets, quoted scope, sequential phases, hazards and mitigation reviews are operator-attested. Exact arithmetic and byte citations do not verify engineering sufficiency, safe operations or complete well costs.",
					evidenceIds,
				},
			],
			uncertainty:
				"Private supplied drilling options and evidence packet. No spud, AFE, capital commitment, field operations, well-control, safety certification or professional engineering acceptance.",
			blockers: drilling.exceptions.map((exception) => ({
				code: /conflict|duplicate/.test(exception.code) ? "conflicting_evidence" : "missing_input",
				message: `Drilling input or proposed coverage requires fresh review: ${exception.code}`,
				references: [],
			})),
		});
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), work, drilling }, signal);
	}
}
