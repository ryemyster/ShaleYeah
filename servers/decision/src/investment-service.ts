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
import { buildInvestmentPacket, parseInvestmentInputs, reconcileInvestment } from "./investment-packet.js";
import { shownInputs, shownViews } from "./shown-results.js";

/** The settings that name the plan, the documents and the policy. */
export const references = ["planSourceRef", "corpusSourceRef", "policySourceRef"] as const;
const PUBLIC_RECORDS_MEANING =
	"Each public record is a lease with the bid that an agency lists. It is no comparable that a specialist has judged, no value of this opportunity, and no result here uses it.";
type SourceName = (typeof references)[number];
type Inputs = ReturnType<typeof parseInvestmentInputs>;
type Packet = EvidencePacket<SourceName, Inputs>;

export class InvestmentServiceError extends Error {
	constructor(
		public readonly code: string,
		/** Which part is meant: its number, or the names of the task's own sections. Never a value or a path. */
		where = "",
	) {
		super(`Investment source work blocked: ${code}${where && ` (${where})`}`);
	}
}

/** The work and the packet that a reviewer sees. */
interface Drafted {
	sourceArtifacts: Packet["snapshots"][number]["source"][];
	work: ReturnType<typeof draftedWork>;
	investment: ReturnType<typeof buildInvestmentPacket>;
}

/** Current source bytes and read/export rights precede every useful Investment result. */
export class InvestmentPacketService extends EvidencePacketService<SourceName, Inputs, Drafted> {
	constructor(options: TaskSourceOptions) {
		super(options, {
			references,
			documents: "corpusSourceRef",
			readScope: "investment:read",
			parse: (content) =>
				parseInvestmentInputs(content("planSourceRef"), content("corpusSourceRef"), content("policySourceRef")),
			refuse: (code, where) => new InvestmentServiceError(code, where),
		});
	}
	/** A specialist's work about another customer or asset is no input of this task, whatever the plan says. */
	protected override async load(...request: Parameters<EvidencePacketService<SourceName, Inputs, Drafted>["load"]>) {
		const packet = await super.load(...request);
		const { customerId, assetId } = packet.config.task.scope;
		if (
			packet.plan.requiredSpecialists.some(({ scope }) => scope.customerId !== customerId || scope.assetId !== assetId)
		)
			throw new InvestmentServiceError("upstream_scope_mismatch");
		return packet;
	}
	inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const shown = (inputs: Inputs) => ({ ...shownInputs(inputs), publicRecordsMeaning: PUBLIC_RECORDS_MEANING });
		return this.overview(reference, who, shown, signal);
	}
	async calculate(reference: unknown, view: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const selected = z.enum(["decision", "bid", "portfolio"]).parse(view);
		const packet = await this.load(reference, who, "read", signal);
		const inputs = { plan: packet.plan, corpus: packet.corpus, policy: packet.policy };
		const result = reconcileInvestment(inputs.plan, inputs.corpus, inputs.policy);
		const { version, planRef, projectRef, policyRef, status, comparisonBasis, conflicts, exceptions } = result;
		const common = { version, planRef, projectRef, policyRef, status, comparisonBasis, conflicts, exceptions };
		return this.sources.deliver(
			packet,
			{
				...this.sources.provenance(packet),
				view: selected,
				investment: withDecimals({
					...common,
					publicRecordRefs: this.publicRecordRefs(packet),
					...shownViews[selected](result, inputs),
				}),
			},
			signal,
		);
	}
	/** Every observation of this role is a quote and nothing else, so the server writes it from the words it finds. */
	protected override proposal(written: unknown, revision: string) {
		return this.quotedProposal(written, revision);
	}
	protected async drafted(packet: Packet, proposal: unknown, revision: string, signal?: AbortSignal) {
		const investment = buildInvestmentPacket(packet.plan, packet.corpus, packet.policy, proposal);
		const evidenceIds = this.evidenceIds(packet);
		const assumptionId = `assumption.investment.${workIdentity(packet.config.task)}`;
		const finding = (key: unknown, value: string, unit: string, reason: string) => ({
			id: `finding.investment.${createHash("sha256").update(reviewJson(key)).digest("hex")}`,
			basis: "assumed",
			value,
			unit,
			evidenceIds,
			assumptionIds: [assumptionId],
			reason,
		});
		const { bid, portfolio } = investment;
		const totalSpend =
			bid.totalSpend === null || bid.currency === null
				? []
				: [
						finding(
							"total-spend",
							bid.totalSpend,
							bid.currency,
							"Exact sum of declared price and required cost amounts; no capital or transaction authority",
						),
					];
		const concentration =
			portfolio.afterFraction === null
				? []
				: [
						finding(
							"after-concentration",
							portfolio.afterFraction,
							"declared-exposure-fraction",
							"Exact declared group exposure divided by total exposure after the proposed addition; no inferred synergy or verified valuation",
						),
					];
		const work = draftedWork({
			subject: "investment",
			task: packet.config.task,
			revision,
			evidence: packet.snapshots.map(({ source }) => source.evidence),
			findings: [
				...investment.mandateChecks.map((row) =>
					finding(
						["mandate", row.metricId],
						row.result,
						"declared-mandate-comparison",
						"Conditional supplied-value comparison in matching units, periods and valuation basis; no investment suitability or professional conclusion",
					),
				),
				...totalSpend,
				...concentration,
				...investment.specialistReviews.map((row) =>
					finding(
						["specialist-review", row.roleId],
						row.reviewStatus,
						"operator-attested-private-diligence-review",
						"Exact original specialist scope/work/request/decision/policy binding; original work remains unchanged and no professional truth is independently certified",
					),
				),
				...investment.observations.map((row) =>
					finding(
						["observation", row.observationRef],
						row.statement,
						"source-reported-investment-observation",
						"Literal attributed original source text with exact UTF-8 citation; unreviewed and not independently verified",
					),
				),
			],
			assumptions: [
				{
					id: assumptionId,
					statement:
						"Specialist exports and review enrollment, economic metrics, price/cost/funding amounts, mandate limits and comparable portfolio exposure are operator-attested scenario inputs. Exact comparisons are conditional on those inputs and preserve source review limits and dissent. No independent professional, valuation, suitability or investment approval is established.",
					evidenceIds,
				},
			],
			uncertainty:
				"Private advisory investment packet. Investment/capital approval, binding bid/transaction, professional/legal/fiduciary conclusions, disclosure, publication and shared-memory authority require separate qualified decisions. No professional acceptance is established.",
			blockers: investment.exceptions.map((exception) => ({
				code: /conflict|duplicate|mismatch|cycle|inconsistent/.test(exception.code)
					? "conflicting_evidence"
					: "missing_input",
				message: `Investment input or proposed coverage requires fresh review: ${exception.code}`,
				references: [],
			})),
		});
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), work, investment }, signal);
	}
}
