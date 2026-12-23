import { createHash } from "node:crypto";
import type { SourcePrincipal } from "@shaleyeah/connectors";
import {
	type ArtifactRef,
	type PluggableSourceArtifact,
	validateContract,
	validateSourceContract,
} from "@shaleyeah/contracts";
import { reviewJson } from "@shaleyeah/sdk";
import { z } from "zod";
import {
	buildDevelopmentPacket,
	developmentRefSchema,
	parseDevelopmentInputs,
	reconcileDevelopment,
} from "./development-packet.js";

const selectionSchema = z
	.object({ evidenceRef: developmentRefSchema, sectionId: developmentRefSchema.shape.id })
	.strict();
const configSchema = z
	.object({
		task: z.unknown(),
		authorityRevision: z.string().regex(/^[a-f0-9]{64}$/),
		planSourceRef: developmentRefSchema,
		corpusSourceRef: developmentRefSchema,
		policySourceRef: developmentRefSchema,
	})
	.strict();
export interface DevelopmentSource {
	bytes: Uint8Array;
	artifact: PluggableSourceArtifact;
}
export interface DevelopmentServiceOptions {
	current: () => Promise<unknown>;
	fetchSource: (
		reference: { id: string; revision: string },
		who: SourcePrincipal,
		operation: "read" | "export",
		signal?: AbortSignal,
	) => Promise<DevelopmentSource>;
	contentGuard: (text: string) => Promise<boolean>;
	maxSourceAgeSeconds: number;
	clock?: () => Date;
}
export class DevelopmentServiceError extends Error {
	constructor(public readonly code: string) {
		super(`Development source work blocked: ${code}`);
	}
}
function deny(code: string): never {
	throw new DevelopmentServiceError(code);
}
const sameRef = (a: { id: string; revision: string }, b: { id: string; revision: string }) =>
	a.id === b.id && a.revision === b.revision;
const same = (a: unknown, b: unknown) => reviewJson(a) === reviewJson(b);
function json(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return deny("invalid_content");
	}
}
function pageBounds(offset: number, maxChars: number) {
	if (
		!Number.isSafeInteger(offset) ||
		offset < 0 ||
		!Number.isSafeInteger(maxChars) ||
		maxChars < 1 ||
		maxChars > 32000
	)
		deny("invalid_pagination");
}
function page(text: string, offset: number, maxChars: number) {
	pageBounds(offset, maxChars);
	const points = Array.from(text);
	return {
		text: points.slice(offset, offset + maxChars).join(""),
		offset,
		offsetUnit: "unicode-code-points" as const,
		nextOffset: offset + maxChars < points.length ? offset + maxChars : null,
	};
}

/** Current source bytes and read/export rights precede every useful Development result. */
export class DevelopmentPacketService {
	constructor(private readonly options: DevelopmentServiceOptions) {
		if (
			!Number.isSafeInteger(options.maxSourceAgeSeconds) ||
			options.maxSourceAgeSeconds < 1 ||
			options.maxSourceAgeSeconds > 31536000 ||
			[options.current, options.fetchSource, options.contentGuard].some((fn) => typeof fn !== "function")
		)
			deny("configuration");
	}
	private fresh(asOf: string) {
		const age = (this.options.clock?.() ?? new Date()).getTime() - Date.parse(asOf);
		if (!Number.isFinite(age) || age < 0 || age > this.options.maxSourceAgeSeconds * 1000) deny("stale_source");
	}
	private async configuration() {
		const config = configSchema.parse(structuredClone(await this.options.current()));
		const task = validateContract(config.task);
		if (task.kind !== "task-assignment" || ["completed", "cancelled", "failed"].includes(task.status))
			deny("task_unavailable");
		const refs = [config.planSourceRef, config.corpusSourceRef, config.policySourceRef];
		if (
			task.inputs.length !== 3 ||
			new Set(task.inputs.map((r) => r.id)).size !== 3 ||
			new Set(refs.map((r) => r.id)).size !== 3 ||
			refs.some((r) => !task.inputs.some((i) => sameRef(i, r)))
		)
			deny("source_binding_mismatch");
		return { ...config, task };
	}
	private async assertCurrent(
		config: Awaited<ReturnType<DevelopmentPacketService["configuration"]>>,
		signal?: AbortSignal,
	) {
		if (!same(config, await this.configuration())) deny("revision_mismatch");
		if (signal?.aborted) deny("cancelled");
	}
	private async fetchBound(
		reference: ArtifactRef,
		config: Awaited<ReturnType<DevelopmentPacketService["configuration"]>>,
		who: SourcePrincipal,
		operation: "read" | "export",
		signal?: AbortSignal,
	) {
		if (signal?.aborted) deny("cancelled");
		if (
			who.customerId !== config.task.scope.customerId ||
			who.employeeId !== config.task.scope.employeeId ||
			!who.scopes.includes("development:read") ||
			!who.scopes.includes("source:read")
		)
			deny("access_denied");
		const fetched = await this.options.fetchSource(
			{ id: reference.id, revision: reference.revision },
			who,
			operation,
			signal,
		);
		const source = validateSourceContract(structuredClone(fetched.artifact), {
			expectedScope: config.task.scope,
			expectedTaskRevision: config.task.revision,
		});
		if (
			source.kind !== "source-artifact" ||
			source.format !== "json" ||
			!same(source.artifact, reference) ||
			!(fetched.bytes instanceof Uint8Array)
		)
			deny("source_binding_mismatch");
		const bytes = Uint8Array.from(fetched.bytes);
		if (
			bytes.byteLength > 8_000_000 ||
			bytes.byteLength !== source.byteLength ||
			createHash("sha256").update(bytes).digest("hex") !== source.evidence.hash.value
		)
			deny("source_binding_mismatch");
		let text: string;
		try {
			text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
		} catch {
			return deny("invalid_content");
		}
		if (
			(await this.options.contentGuard(text)) !== true ||
			(await this.options.contentGuard(reviewJson(source))) !== true
		)
			deny("unsafe_content");
		this.fresh(source.evidence.asOf);
		if (signal?.aborted) deny("cancelled");
		return { source, bytes, text };
	}
	private async load(reference: unknown, who: SourcePrincipal, operation: "read" | "export", signal?: AbortSignal) {
		if (signal?.aborted) deny("cancelled");
		const ref = developmentRefSchema.parse(reference),
			config = await this.configuration();
		if (!sameRef(ref, config.task)) deny("revision_mismatch");
		const snapshots: Awaited<ReturnType<DevelopmentPacketService["fetchBound"]>>[] = [];
		let size = 0;
		for (const input of config.task.inputs) {
			const snapshot = await this.fetchBound(input, config, who, operation, signal);
			if ((size += snapshot.bytes.byteLength) > 8_000_000) deny("source_limit");
			snapshots.push(snapshot);
		}
		const text = (ref: { id: string; revision: string }) =>
			snapshots.find((s) => sameRef(s.source.artifact, ref))!.text;
		const inputs = parseDevelopmentInputs(
			json(text(config.planSourceRef)),
			json(text(config.corpusSourceRef)),
			json(text(config.policySourceRef)),
		);
		await this.assertCurrent(config, signal);
		return { config, snapshots, ...inputs };
	}
	private publicPacket(packet: Awaited<ReturnType<DevelopmentPacketService["load"]>>) {
		return {
			taskRef: { id: packet.config.task.id, revision: packet.config.task.revision },
			sourceArtifact: packet.snapshots.find((s) => sameRef(s.source.artifact, packet.config.corpusSourceRef))!.source,
			sourceArtifacts: packet.snapshots.map((s) => s.source),
		};
	}
	private async deliver<T>(
		packet: Awaited<ReturnType<DevelopmentPacketService["load"]>>,
		value: T,
		signal?: AbortSignal,
	) {
		if ((await this.options.contentGuard(reviewJson(value))) !== true) deny("unsafe_content");
		await this.assertCurrent(packet.config, signal);
		for (const snapshot of packet.snapshots) this.fresh(snapshot.source.evidence.asOf);
		return value;
	}
	private evidence(packet: Awaited<ReturnType<DevelopmentPacketService["load"]>>, input: unknown) {
		const ref = selectionSchema.parse(input);
		const documents = packet.corpus.documents.filter((d) => sameRef(d.evidenceRef, ref.evidenceRef));
		const section =
			documents.length === 1 ? documents[0].sections.find((s) => s.sectionId === ref.sectionId) : undefined;
		if (!section) deny("evidence_unavailable");
		return { document: documents[0], section };
	}
	async inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		return this.deliver(
			packet,
			{
				...this.publicPacket(packet),
				plan: packet.plan,
				policy: packet.policy,
				evidence: packet.corpus.documents.map((d) => ({
					evidenceRef: d.evidenceRef,
					projectRef: d.projectRef,
					planRef: d.planRef,
					asOfDate: d.asOfDate,
					sourceStatus: d.sourceStatus,
					kind: d.kind,
					sections: d.sections.map((s) => ({ sectionId: s.sectionId, byteLength: Buffer.byteLength(s.text) })),
				})),
				reviewStatus: "unreviewed" as const,
				operationalApproval: false as const,
			},
			signal,
		);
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
		const fields =
			selected === "progress"
				? { progress: development.progress }
				: selected === "plans"
					? { scenarios: development.scenarios }
					: {
							scenarios: development.scenarios.map((row) => ({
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
								horizonDaysExact: row.horizonDaysExact,
								blockers: row.blockers,
							})),
						};
		return this.deliver(
			packet,
			{ ...this.publicPacket(packet), view: selected, development: { ...common, ...fields } },
			signal,
		);
	}
	async readEvidence(
		reference: unknown,
		selection: unknown,
		who: SourcePrincipal,
		offset = 0,
		maxChars = 16000,
		signal?: AbortSignal,
	) {
		pageBounds(offset, maxChars);
		const selected = selectionSchema.parse(selection),
			packet = await this.load(reference, who, "read", signal);
		const { document, section } = this.evidence(packet, selected);
		return this.deliver(
			packet,
			{
				...this.publicPacket(packet),
				evidenceRef: document.evidenceRef,
				projectRef: document.projectRef,
				planRef: document.planRef,
				sectionId: section.sectionId,
				sourceStatus: document.sourceStatus,
				...page(section.text, offset, maxChars),
			},
			signal,
		);
	}
	async cite(reference: unknown, selection: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const selected = selectionSchema
			.extend({
				quote: z.string().min(1).max(8192),
				occurrence: z.number().int().min(0).max(4096).optional(),
			})
			.strict()
			.parse(selection);
		const packet = await this.load(reference, who, "read", signal);
		const { section } = this.evidence(packet, {
			evidenceRef: selected.evidenceRef,
			sectionId: selected.sectionId,
		});
		const bytes = Buffer.from(section.text, "utf8"),
			quote = Buffer.from(selected.quote, "utf8");
		if (quote.toString("utf8") !== selected.quote) deny("invalid_quote");
		let start = bytes.indexOf(quote);
		if (start < 0) deny("quote_unavailable");
		if (selected.occurrence === undefined && bytes.indexOf(quote, start + 1) >= 0) deny("ambiguous_quote");
		for (let index = 0; index < (selected.occurrence ?? 0); index++) {
			start = bytes.indexOf(quote, start + 1);
			if (start < 0) deny("quote_unavailable");
		}
		return this.deliver(
			packet,
			{
				...this.publicPacket(packet),
				citation: {
					evidenceRef: selected.evidenceRef,
					sectionId: selected.sectionId,
					startByte: start,
					endByte: start + quote.byteLength,
					quote: selected.quote,
					sha256: createHash("sha256").update(quote).digest("hex"),
				},
			},
			signal,
		);
	}
	async draft(reference: unknown, proposal: unknown, revision: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const workRevision = developmentRefSchema.shape.revision.parse(revision);
		const packet = await this.load(reference, who, "export", signal);
		const development = buildDevelopmentPacket(packet.plan, packet.corpus, packet.policy, proposal);
		const evidenceIds = packet.snapshots.map((s) => s.source.evidence.id);
		const identity = createHash("sha256").update(reviewJson(packet.config.task.scope)).digest("hex");
		const assumptionId = `assumption.development.${identity}`;
		const finding = (key: unknown, value: string, unit: string, reason: string) => ({
			id: `finding.development.${createHash("sha256").update(reviewJson(key)).digest("hex")}`,
			basis: "assumed",
			value,
			unit,
			evidenceIds,
			assumptionIds: [assumptionId],
			reason,
		});
		const work = validateContract({
			contractVersion: "0.1.0",
			kind: "work-product",
			scope: packet.config.task.scope,
			taskRevision: packet.config.task.revision,
			artifact: {
				id: `work.development.${identity}`,
				revision: workRevision,
				uri: `urn:shaleyeah:development:${identity}:${encodeURIComponent(workRevision)}`,
			},
			status: development.status === "ready-for-review" ? "ready_for_review" : "blocked",
			inputs: packet.config.task.inputs,
			evidence: packet.snapshots.map((s) => s.source.evidence),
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
			review: { status: "unreviewed", decisionRefs: [] },
		});
		if (work.kind !== "work-product") deny("invalid_work");
		return this.deliver(packet, { ...this.publicPacket(packet), work, development }, signal);
	}
	private async source(reference: unknown, operation: "read" | "export", who: SourcePrincipal, signal?: AbortSignal) {
		const ref = developmentRefSchema.parse(reference),
			config = await this.configuration();
		const input = config.task.inputs.find((r) => sameRef(r, ref));
		if (!input) deny("source_binding_mismatch");
		const snapshot = await this.fetchBound(input, config, who, operation, signal);
		await this.assertCurrent(config, signal);
		this.fresh(snapshot.source.evidence.asOf);
		return snapshot;
	}
	async readSource(reference: unknown, who: SourcePrincipal, offset = 0, maxChars = 16000, signal?: AbortSignal) {
		pageBounds(offset, maxChars);
		const snapshot = await this.source(reference, "read", who, signal);
		return { sourceArtifact: snapshot.source, ...page(snapshot.text, offset, maxChars) };
	}
	async sourceMetadata(reference: unknown, operation: "read" | "export", who: SourcePrincipal, signal?: AbortSignal) {
		z.enum(["read", "export"]).parse(operation);
		return { sourceArtifact: (await this.source(reference, operation, who, signal)).source, operation };
	}
	async reviewSource(id: string, who: SourcePrincipal, signal?: AbortSignal) {
		const config = await this.configuration(),
			input = config.task.inputs.find((r) => r.id === id);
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
