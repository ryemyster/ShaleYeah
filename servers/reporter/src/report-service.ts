import type { SourcePrincipal } from "@shaleyeah/connectors";
import {
	draftedWork,
	exactRefSchema,
	parseSharedWork,
	type SharedWork,
	sameRef,
	type TaskPacket,
	type TaskSourceOptions,
	TaskSourceService,
} from "@shaleyeah/sdk";
import {
	assembleReport,
	deny,
	MAX_STATED,
	openPointsOf,
	ReportError,
	type ReportSource,
	reportDraftSchema,
	reportedWork,
	requirementsSchema,
	statedFindings,
	unknownSource,
} from "./report.js";

/** The setting that names what the owner asks for. Every other file of a task is reviewed work. */
export const references = ["requirementsSourceRef"] as const;
type SourceName = (typeof references)[number];
/** The requirements, and up to 31 reviewed work products. */
const MAX_SOURCES = 32;
/** Stands beside the open points: what a reader could take them for, and what they do not show. */
const MEANING = {
	agreement: "nobody-compared-them",
	agreementMeaning:
		"Nobody has compared the works as a whole, so say neither that the sources agree nor that they do not agree. Only findings with the same ID are compared, and those that differ are the conflicts in check_report_sources. Two employees usually name the same thing differently.",
	approvalMeaning:
		"approvedBy says who approved the work itself. person means that a reviewer looked at it, and policy that nobody did. Neither makes a value right.",
} as const;
type Packet = Awaited<ReturnType<ReportService["load"]>>;

/** Who prepared the work, who approved it, and how much of it is known. */
function describe({ sourceId, shared: { work, decision, approvedBy, sharedAt } }: ReportSource) {
	return {
		sourceId,
		employeeId: work.scope.employeeId,
		workRef: { id: work.artifact.id, revision: work.artifact.revision },
		approvedBy,
		approvedAt: decision.decidedAt,
		sharedAt,
		findings: work.findings.length,
		unknownFindings: work.findings.filter(({ basis }) => basis === "unknown").length,
		oldestEvidence: work.evidence.map(({ asOf }) => asOf).sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null,
	};
}

/** Assembles a private report from work that other employees' reviewers approved and shared. It changes no value. */
export class ReportService extends TaskSourceService<SourceName> {
	private readonly now: () => Date;
	constructor(options: TaskSourceOptions) {
		super(options, {
			references,
			maxSources: MAX_SOURCES,
			formats: ["json"],
			scopes: ["reporter:read", "source:read"],
			refuse: (code) => new ReportError(code),
		});
		this.now = options.clock ?? (() => new Date());
	}
	/** Work counts only if its reviewer shared it with exactly this employee, about exactly this asset. */
	private accepted({ config }: TaskPacket<SourceName>, value: unknown): SharedWork {
		const shared = parseSharedWork(value, (code) => new ReportError(code));
		const { customerId, assetId, employeeId } = config.task.scope;
		const { recipient, work } = shared;
		if (recipient.customerId !== customerId || recipient.employeeId !== employeeId) deny("not_shared");
		if (work.scope.customerId !== customerId || work.scope.assetId !== assetId) deny("source_scope");
		return shared;
	}
	private async load(reference: unknown, who: SourcePrincipal, use: "read" | "export", signal?: AbortSignal) {
		const packet = await this.sources.load(reference, who, use, signal);
		const { requirementsSourceRef } = packet.config;
		const named = this.sources.named(packet, "requirementsSourceRef");
		const requirements = requirementsSchema.safeParse(this.sources.json(named));
		if (!requirements.success) return deny("invalid_requirements");
		const works = packet.snapshots
			.filter(({ source }) => !sameRef(source.artifact, requirementsSourceRef))
			.map((snapshot) => ({
				sourceId: snapshot.source.artifact.id,
				shared: this.accepted(packet, this.sources.json(snapshot)),
			}));
		if (!works.length) deny("missing_sources");
		if (new Set(works.map(({ shared }) => shared.work.artifact.id)).size !== works.length) deny("duplicate_source");
		return { ...packet, requirements: requirements.data, works };
	}
	/** What the owner asks for, and whose reviewed work there is. */
	async inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		const { requirements, works } = packet;
		const listed = works.map((source) => ({
			...describe(source),
			stated: statedFindings(source),
			omittedFindings: Math.max(0, source.shared.work.findings.length - MAX_STATED),
		}));
		const result = {
			...this.sources.provenance(packet),
			requirements,
			works: listed,
			statedMeaning:
				"stated has each finding of the work with its value, unit and basis, as its reviewer approved it. The assumptions, the uncertainty and the omittedFindings stand in read_reviewed_work.",
			...MEANING,
		};
		return this.sources.deliver(packet, result, signal);
	}
	/** One reviewed work product: its findings, assumptions and uncertainty, as they were approved. */
	async readWork(reference: unknown, sourceId: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const id = exactRefSchema.shape.id.parse(sourceId);
		const packet = await this.load(reference, who, "read", signal);
		const source = packet.works.find((item) => item.sourceId === id) ?? unknownSource(packet.works);
		const { findings, assumptions, uncertainty, confidence = null } = source.shared.work;
		const { task } = packet.config;
		const result = {
			taskRef: { id: task.id, revision: task.revision },
			...describe(source),
			reviewReason: source.shared.decision.reason,
			reviewed: { findings, assumptions, uncertainty, confidence },
			/** A reader who looked for a value here, and not where it stands, said that nobody knows it. */
			otherWorks: Object.fromEntries(
				packet.works.filter((item) => item !== source).map((item) => [item.sourceId, statedFindings(item)]),
			),
		};
		return this.sources.deliver(packet, result, signal);
	}
	/** What a reader has to know first: conflicts, unknown values and old evidence. */
	async check(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		const openPoints = openPointsOf(packet.works, packet.requirements, this.now());
		const openPointsMeaning =
			"This lists only what is open: conflicts, unknown values and old evidence. What the works state, with every value, stands in read_report_inputs.";
		const result = { ...this.sources.provenance(packet), openPoints, openPointsMeaning, ...MEANING };
		return this.sources.deliver(packet, result, signal);
	}
	/** Assemble the report from what the employee wrote. The review does the same again from the stored words. */
	async compose(reference: unknown, written: unknown, revision: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const words = reportDraftSchema.parse(written);
		const workRevision = exactRefSchema.shape.revision.parse(revision);
		const packet = await this.load(reference, who, "export", signal);
		const { requirements, works } = packet;
		const { markdown, openPoints } = assembleReport(works, requirements, words, this.now());
		const publication = {
			version: "0.1.0" as const,
			written: words,
			requirements,
			sources: works.map(describe),
			openPoints,
			markdown,
			publicationAllowed: false as const,
		};
		const work = draftedWork({
			subject: "report",
			task: packet.config.task,
			revision: workRevision,
			evidence: packet.snapshots.map(({ source }) => source.evidence),
			...reportedWork(works),
			uncertainty:
				"Each source states its own uncertainty, and the report repeats all of them. The summary is the employee's and not verified. No value was changed, and nothing is published.",
			blockers: this.blockers(packet, openPoints),
		});
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), work, publication }, signal);
	}
	/** A report that hides a conflict or old evidence behind a summary must not go out. */
	private blockers({ works }: Packet, { conflicts, oldEvidence }: ReturnType<typeof openPointsOf>) {
		const workOf = (sourceId: string) =>
			works.flatMap((source) => (source.sourceId === sourceId ? [describe(source).workRef] : []));
		return [
			...conflicts.map(({ findingId, stated }) => ({
				code: "conflicting_evidence",
				message: `Conflicting findings: ${findingId}`,
				references: stated.flatMap(({ sourceId }) => workOf(sourceId)),
			})),
			...oldEvidence.map(({ sourceId, evidenceId, ageInDays }) => ({
				code: "stale_evidence",
				message: `Evidence ${evidenceId} is ${ageInDays} days old`,
				references: workOf(sourceId),
			})),
		];
	}
}
