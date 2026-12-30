import { createHash } from "node:crypto";
import type { SourcePrincipal } from "@shaleyeah/connectors";
import {
	type BoundSource,
	draftedWork,
	exactRefSchema,
	reviewJson,
	sameRef,
	type TaskPacket,
	type TaskSourceOptions,
	TaskSourceService,
} from "@shaleyeah/sdk";
import type { z } from "zod";
import {
	checkDisposition,
	dispositionDraftSchema,
	dispositionPolicySchema,
	dispositionProposalSchema,
	disposition as proposed,
} from "./qa-disposition.js";
import { deny, QAError } from "./qa-error.js";
import { evaluateQARules, qaProfileSchema } from "./qa-rules.js";
import type { QAResultStore } from "./qa-store.js";

/** The settings that name the rules and what may be done about a defect. */
export const references = ["profileSourceRef", "policySourceRef"] as const;
type SourceName = (typeof references)[number];
/** The rules, the policy, and up to 62 files of data. */
const MAX_SOURCES = 64;
/** Stands beside every result: what a reader could take it for, and what it does not show. */
const MEANING = {
	dataIsRight: "unknown",
	statusMeaning:
		"PASS means that every rule that ran held. FAIL means that at least one did not. UNTESTED means that a rule could not run, because something is missing. ERROR means that a file could not be read. None of them says that the data is right.",
	placesMeaning:
		"defects are what a rule found wrong. untestedRows could not be checked: they are no defect, and they did not pass. noValueIn names the source that has no value there.",
	comparisonMeaning:
		"reference is what the other source says. A comparison shows that two sources differ, and not which of them is right.",
	unreadMeaning:
		"A source under unreadSources is part of the task and gave nothing to check: source_unavailable means that it could not be reached, revision_mismatch that it is not the approved file, and conflicting_evidence that it breaks its declared format.",
} as const;

/** Stands in the list of rules and files, which a model took for the result. */
const RESULT_MEANING =
	"This lists the rules and the files, and does not say whether the data passed. run_quality_tests says so now. It only reads, and needs nobody's permission.";

type Payload = ReturnType<typeof evaluateQARules>;
/** Exactly what was checked. A result counts only while all of it is unchanged. */
interface Binding {
	profileSha256: string;
	evidence: BoundSource["source"]["evidence"][];
	unread: TaskPacket<SourceName>["unread"];
}
interface Saved {
	binding: Binding;
	payload: Payload;
}

const hash = (value: unknown) => createHash("sha256").update(reviewJson(value)).digest("hex");
const equal = (left: unknown, right: unknown) => reviewJson(left) === reviewJson(right);

export interface QAServiceOptions extends TaskSourceOptions {
	store: QAResultStore;
	retentionSeconds: number;
}
type Packet = Awaited<ReturnType<QAService["load"]>>;
export type QAReport = ReturnType<QAService["described"]>;

/** Runs the approved rules on the permitted data. It changes no data, and lowers no rule. */
export class QAService extends TaskSourceService<SourceName> {
	private readonly now: () => Date;
	constructor(private readonly options: QAServiceOptions) {
		super(options, {
			references,
			maxSources: MAX_SOURCES,
			formats: ["json", "csv"],
			scopes: ["qa:read", "source:read"],
			// A file that is missing, changed or broken is a result, and no reason to hide what the others show.
			mayBeUnread: ["source_unavailable", "revision_mismatch", "conflicting_evidence"],
			refuse: (code) => new QAError(code),
		});
		this.now = options.clock ?? (() => new Date());
	}
	private async load(reference: unknown, who: SourcePrincipal, use: "read" | "export", signal?: AbortSignal) {
		const packet = await this.sources.load(reference, who, use, signal);
		const named = <Schema extends z.ZodType>(name: SourceName, schema: Schema): z.infer<Schema> => {
			const parsed = schema.safeParse(this.sources.json(this.sources.named(packet, name)));
			return parsed.success ? parsed.data : deny("invalid_inputs", name === "policySourceRef" ? "policy" : "rules");
		};
		const profile = named("profileSourceRef", qaProfileSchema);
		const policy = named("policySourceRef", dispositionPolicySchema);
		const data = packet.snapshots.filter(({ source }) => !isNamed(packet, source.artifact));
		return { ...packet, profile, policy, data };
	}
	private binding({ profile, data, unread }: Packet): Binding {
		return { profileSha256: hash(profile), evidence: data.map(({ source }) => source.evidence), unread };
	}
	/** The rules, the files and what may be done about a defect, before anything is checked. */
	async inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		const { profile, policy, data, unread } = packet;
		const result = {
			...this.sources.provenance(packet),
			profile,
			data: data.map(({ source: { artifact, format, units, evidence } }) => ({
				sourceRef: { id: artifact.id, revision: artifact.revision },
				format,
				units,
				asOf: evidence.asOf,
			})),
			unreadSources: unread,
			dispositionPolicy: policy,
			resultMeaning: RESULT_MEANING,
		};
		return this.sources.deliver(packet, result, signal);
	}
	/** Run the rules now, and keep the result, so that a later step rests on exactly this one. */
	async run(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		const { profile, data } = packet;
		const { scope } = packet.config.task;
		const unread = packet.unread.map(({ ref: { id }, code }) => ({ id, code }));
		const now = this.now();
		const payload = evaluateQARules({ scope, profile, sources: data, unread, evaluatedAt: now.toISOString() });
		const saved: Saved = { binding: this.binding(packet), payload };
		// Nothing is kept unless it may be given out.
		await this.sources.deliver(packet, saved, signal);
		const expiresAt = new Date(now.getTime() + this.options.retentionSeconds * 1000).toISOString();
		const resultRef = this.options.store.put(scope, saved, expiresAt);
		return this.sources.deliver(packet, this.described(packet, resultRef, saved), signal);
	}
	/** Read a kept result again. Without a reference it is the newest one of the task, and if there is none, the rules run
	 * now: a caller who was told to run them first often stopped there. */
	async report(reference: unknown, resultRef: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "export", signal);
		if (resultRef === undefined && !this.options.store.newest(packet.config.task.scope))
			return this.run(reference, who, signal);
		return this.sources.deliver(packet, this.kept(packet, resultRef), signal);
	}
	private kept(packet: Packet, resultRef: unknown) {
		const { scope } = packet.config.task;
		const ref =
			resultRef === undefined
				? (this.options.store.newest(scope) ?? deny("no_result", "run the rules first"))
				: exactRefSchema.parse(resultRef);
		const saved = this.options.store.get(scope, ref) as Saved;
		if (!equal(saved.binding, this.binding(packet)))
			deny("revision_mismatch", "the rules or the data changed: run again");
		return this.described(packet, ref, saved);
	}
	private described(packet: Packet, resultRef: { id: string; revision: string }, { payload }: Saved) {
		const { status, counts, passRate, coverage, results, disclosures, profile } = payload;
		return {
			...this.sources.provenance(packet),
			schemaVersion: "0.1.0" as const,
			kind: "qa-observed-report" as const,
			resultRef,
			evaluatedAt: payload.evaluatedAt,
			profile,
			summary: { status, counts, passRate, coverage, rateScale: "fraction" as const },
			results,
			unreadSources: packet.unread,
			disclosures,
			...MEANING,
		};
	}
	/** What was observed, as findings that others can read. A rule that did not run stays unknown. */
	private observedFindings({ results }: QAReport) {
		return results.map(({ rule, status, reason, evidenceIds }) => {
			const known = ["PASS", "FAIL"].includes(status) && evidenceIds.length > 0;
			return {
				id: `finding.qa.${hash(rule).slice(0, 32)}`,
				basis: known ? "measured" : "unknown",
				value: known ? status : null,
				unit: "not_applicable",
				...(known ? {} : { reason }),
				evidenceIds: known ? evidenceIds : [],
				assumptionIds: [],
			};
		});
	}
	/** Propose what to do about a result, from what the employee wrote. `reviewEnds` is when the right to approve it
	 * ends, because nothing may outlast that. */
	async compose(
		reference: unknown,
		written: unknown,
		revision: unknown,
		who: SourcePrincipal,
		signal?: AbortSignal,
		reviewEnds = Number.POSITIVE_INFINITY,
	) {
		const { resultRef, expiresAt, ...words } = dispositionDraftSchema.parse(written);
		const packet = await this.load(reference, who, "export", signal);
		const latest = Math.min(this.now().getTime() + packet.policy.maxTtlSeconds * 1000, reviewEnds);
		const proposal = { ...words, expiresAt: expiresAt ?? new Date(latest).toISOString() };
		return this.drafted(packet, { resultRef, proposal }, revision, signal);
	}
	/** Propose it again from a complete proposal, such as the one that a reviewer sees. */
	async draft(
		reference: unknown,
		{ resultRef, proposal }: { resultRef: unknown; proposal: unknown },
		revision: unknown,
		who: SourcePrincipal,
		signal?: AbortSignal,
	) {
		return this.drafted(await this.load(reference, who, "export", signal), { resultRef, proposal }, revision, signal);
	}
	private drafted(
		packet: Packet,
		{ resultRef, proposal }: { resultRef: unknown; proposal: unknown },
		revision: unknown,
		signal?: AbortSignal,
	) {
		const workRevision = exactRefSchema.shape.revision.parse(revision);
		const report = this.kept(packet, resultRef);
		const parsed = dispositionProposalSchema.parse(proposal);
		checkDisposition(parsed, packet.policy, report.results, this.now(), deny);
		const { sourceArtifacts: _artifacts, taskRef: _task, ...observedReport } = report;
		const disposition = proposed(parsed, packet.policy, observedReport);
		const work = draftedWork({
			subject: "quality",
			task: packet.config.task,
			revision: workRevision,
			evidence: packet.snapshots.map(({ source }) => source.evidence),
			findings: this.observedFindings(report),
			assumptions: [],
			uncertainty: `Proposed ${parsed.action}; original observed QA status ${report.summary.status} remains unchanged. Exact owner review required. No repaired data, certification or release approval.`,
			// A reviewer has to see every file of the task, so a proposal without one of them cannot be submitted.
			blockers: packet.unread.map(({ ref, code }) => ({
				code: "missing_input",
				message: `A file of the task could not be read: ${code}. Supply it, or take it out of the task`,
				references: [ref],
			})),
		});
		return this.sources.deliver(packet, { ...this.sources.provenance(packet), work, disposition }, signal);
	}
}
const isNamed = ({ config }: TaskPacket<SourceName>, artifact: z.infer<typeof exactRefSchema>) =>
	references.some((name) => sameRef(artifact, config[name]));
