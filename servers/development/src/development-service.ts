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
import { buildDevelopmentPacket, parseDevelopmentInputs, reconcileDevelopment } from "./development-packet.js";
import { DATE_MEANING, withDates } from "./schedule-dates.js";

/** The settings that name the plan, the documents and the policy. */
export const references = ["planSourceRef", "corpusSourceRef", "policySourceRef"] as const;
/** Stands next to the options, because a feasible schedule looks like the best one, and a quoted total like the budget. */
const PLAN_MEANING = {
	bestPlan: "unknown",
	bestPlanMeaning:
		"Nobody compared all possible plans. Each option places the activities in the operator's order of priority, each as early as it fits.",
	projectCost: "unknown",
	projectCostMeaning:
		"What the project costs is not known. Each total adds only the quoted lines that the policy requires.",
} as const;
type SourceName = (typeof references)[number];
type Inputs = ReturnType<typeof parseDevelopmentInputs>;
type Packet = EvidencePacket<SourceName, Inputs>;

export class DevelopmentServiceError extends Error {
	constructor(
		public readonly code: string,
		/** Which part is meant: its number, or the names of the task's own sections. Never a value or a path. */
		where = "",
	) {
		super(`Development source work blocked: ${code}${where && ` (${where})`}`);
	}
}

/** The work and the packet that a reviewer sees. */
interface Drafted {
	sourceArtifacts: Packet["snapshots"][number]["source"][];
	work: ReturnType<typeof draftedWork>;
	development: ReturnType<typeof buildDevelopmentPacket>;
}

/** Current source bytes and read/export rights precede every useful Development result. */
export class DevelopmentPacketService extends EvidencePacketService<SourceName, Inputs, Drafted> {
	constructor(options: TaskSourceOptions) {
		super(options, {
			references,
			documents: "corpusSourceRef",
			readScope: "development:read",
			parse: (content) =>
				parseDevelopmentInputs(content("planSourceRef"), content("corpusSourceRef"), content("policySourceRef")),
			refuse: (code, where) => new DevelopmentServiceError(code, where),
		});
	}
	inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		return this.overview(reference, who, ({ plan, policy }) => ({ plan, policy }), signal);
	}
	async calculate(reference: unknown, view: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const selected = z.enum(["plans", "timeline", "progress"]).parse(view);
		const packet = await this.load(reference, who, "read", signal);
		const development = reconcileDevelopment(packet.plan, packet.corpus, packet.policy);
		const common = {
			version: development.version,
			planRef: development.planRef,
			projectRef: development.projectRef,
			asOfDate: development.asOfDate,
			basis: development.basis,
			status: development.status,
			reviewStatus: development.reviewStatus,
			operationalApproval: development.operationalApproval,
			capitalApproval: development.capitalApproval,
			adoptedPlan: development.adoptedPlan,
			professionalAcceptance: development.professionalAcceptance,
			coverage: development.coverage,
			exceptions: development.exceptions,
		};
		const { calendar } = packet.plan;
		const scenarios = development.scenarios.map((row) => ({
			...withDates(row, calendar),
			activities: row.activities.map((activity) => withDates(activity, calendar)),
			phases: row.phases.map((phase) => withDates(phase, calendar)),
			milestones: row.milestones.map((milestone) => withDates(milestone, calendar)),
		}));
		const fields =
			selected === "progress"
				? { progress: development.progress }
				: selected === "plans"
					? { ...PLAN_MEANING, dateMeaning: DATE_MEANING, scenarios }
					: {
							dateMeaning: DATE_MEANING,
							scenarios: scenarios.map((row) => ({
								optionRef: row.optionRef,
								label: row.label,
								resourceSetRef: row.resourceSetRef,
								method: row.method,
								optimalityClaim: row.optimalityClaim,
								status: row.status,
								precedenceLowerBoundDays: row.precedenceLowerBoundDays,
								precedenceCriticalPathActivityIds: row.precedenceCriticalPathActivityIds,
								precedenceBasis: row.precedenceBasis,
								activities: row.activities,
								phases: row.phases,
								milestones: row.milestones,
								finishDayExact: row.finishDayExact,
								finishDate: row.finishDate,
								horizonDaysExact: row.horizonDaysExact,
								blockers: row.blockers,
							})),
						};
		return this.sources.deliver(
			packet,
			{
				...this.sources.provenance(packet),
				view: selected,
				development: withDecimals({ ...common, publicRecordRefs: this.publicRecordRefs(packet), ...fields }),
			},
			signal,
		);
	}
	protected async drafted(packet: Packet, proposal: unknown, revision: string, signal?: AbortSignal) {
		const development = buildDevelopmentPacket(packet.plan, packet.corpus, packet.policy, proposal);
		const evidenceIds = this.evidenceIds(packet);
		const assumptionId = `assumption.development.${workIdentity(packet.config.task)}`;
		const finding = (key: unknown, value: string, unit: string, reason: string) => ({
			id: `finding.development.${createHash("sha256").update(reviewJson(key)).digest("hex")}`,
			basis: "assumed",
			value,
			unit,
			evidenceIds,
			assumptionIds: [assumptionId],
			reason,
		});
		const work = draftedWork({
			subject: "development",
			task: packet.config.task,
			revision,
			evidence: packet.snapshots.map(({ source }) => source.evidence),
			findings: [
				...development.scenarios
					.filter((row) => row.finishDayExact !== null)
					.map((row) =>
						finding(
							["schedule", row.optionRef],
							row.finishDayExact!,
							"elapsed-day",
							"Exact supplied-priority scenario finish under the supplied calendar, dependencies and resource constraints; not a global optimum or adopted plan",
						),
					),
				...development.scenarios
					.filter((row) => row.costs.totalExact !== null)
					.map((row) =>
						finding(
							["quoted-cost", row.optionRef],
							row.costs.totalExact!,
							row.costs.currency,
							"Required supplied quote lines rounded half-up to cents then summed; not complete actual project cost or capital authority",
						),
					),
				...development.scenarios.map((row) =>
					finding(
						["scenario-status", row.optionRef],
						row.status,
						"planning-option-status",
						"Feasibility is limited to the supplied constraints and quoted scope; known infeasible alternatives are retained",
					),
				),
				...development.scenarios.flatMap((row) =>
					row.phases
						.filter((phase) => phase.spanDaysExact !== null)
						.map((phase) =>
							finding(
								["phase-span", row.optionRef, phase.phaseId],
								phase.spanDaysExact!,
								"elapsed-day",
								"Elapsed span of supplied phase members including resource/release waits, not their summed work durations",
							),
						),
				),
				...development.progress.activities
					.filter((row) => row.reportedPercentExact !== null)
					.map((row) =>
						finding(
							["reported-progress", row.activityId],
							row.reportedPercentExact!,
							"percent",
							"Attributed operator-reported activity progress at the requested as-of cut; not inferred project completion",
						),
					),
				...(development.progress.knownReportedCostSubtotalExact === null
					? []
					: [
							finding(
								["reported-cost-subtotal"],
								development.progress.knownReportedCostSubtotalExact,
								packet.policy.currency,
								"Known reported activity cost subtotal with explicit coverage; complete project/overhead actuals are not established",
							),
						]),
				...development.progress.metrics.flatMap((row) => {
					const value = row.valueExact ?? row.valueText;
					return row.state === "reported" && row.unit !== null && value !== null
						? [
								finding(
									["reported-metric", row.metricId],
									value,
									row.unit,
									"Attributed reported metric only; no independent safety, quality, compliance or success certification",
								),
							]
						: [];
				}),
				...development.progress.scenarioComparisons.flatMap((scenario) =>
					scenario.activities.flatMap((row) =>
						[
							{ field: "start-variance", value: row.startVarianceDaysExact, unit: "elapsed-day" },
							{ field: "finish-variance", value: row.finishVarianceDaysExact, unit: "elapsed-day" },
							{
								field: "completed-quoted-cost-variance",
								value: row.completedQuotedCostVarianceExact,
								unit: packet.policy.currency,
							},
						].flatMap((comparison) =>
							comparison.value === null
								? []
								: [
										finding(
											[comparison.field, scenario.optionRef, row.activityId],
											comparison.value,
											comparison.unit,
											"Comparison only where reported actual dates or completed-activity cost and the supplied scenario quote basis are present; project overhead excluded",
										),
									],
						),
					),
				),
				...development.observations.map((row) =>
					finding(
						["observation", row.observationRef],
						row.statement,
						"proposed-development-observation",
						`${row.kind}: unreviewed proposed analysis with exact evidence citations`,
					),
				),
			],
			assumptions: [
				{
					id: assumptionId,
					statement:
						"Supplied inventory, forecast/cost revisions, durations, priorities, resource availability, release constraints, quotes and reported actuals are operator-attested. The bounded earliest-feasible insertion follows supplied priority, not a global optimum. Line-rounded quote totals do not establish complete project cost, and reported metrics are not independently verified.",
					evidenceIds,
				},
			],
			uncertainty:
				"Private constrained development analysis. No adopted plan, FDP/FID/sanction, AFE/funding, vendor commitment, drilling/facility execution, regulatory submission, global optimality or professional acceptance.",
			blockers: development.exceptions.map((exception) => ({
				code: /conflict|duplicate|mismatch|cycle|inconsistent/.test(exception.code)
					? "conflicting_evidence"
					: "missing_input",
				message: `Development input or proposed coverage requires fresh review: ${exception.code}`,
				references: [],
			})),
		});
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), work, development }, signal);
	}
}
