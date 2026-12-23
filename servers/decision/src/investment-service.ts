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
	buildInvestmentPacket,
	investmentRefSchema,
	parseInvestmentInputs,
	reconcileInvestment,
} from "./investment-packet.js";

const selectionSchema = z
	.object({ evidenceRef: investmentRefSchema, sectionId: investmentRefSchema.shape.id })
	.strict();
const configSchema = z
	.object({
		task: z.unknown(),
		authorityRevision: z.string().regex(/^[a-f0-9]{64}$/),
		planSourceRef: investmentRefSchema,
		corpusSourceRef: investmentRefSchema,
		policySourceRef: investmentRefSchema,
	})
	.strict();
export interface InvestmentSource {
	bytes: Uint8Array;
	artifact: PluggableSourceArtifact;
}
export interface InvestmentServiceOptions {
	current: () => Promise<unknown>;
	fetchSource: (
		reference: { id: string; revision: string },
		who: SourcePrincipal,
		operation: "read" | "export",
		signal?: AbortSignal,
	) => Promise<InvestmentSource>;
	contentGuard: (text: string) => Promise<boolean>;
	maxSourceAgeSeconds: number;
	clock?: () => Date;
}
export class InvestmentServiceError extends Error {
	constructor(public readonly code: string) {
		super(`Investment source work blocked: ${code}`);
	}
}
function deny(code: string): never {
	throw new InvestmentServiceError(code);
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

/** Current source bytes and read/export rights precede every useful Investment result. */
export class InvestmentPacketService {
	constructor(private readonly options: InvestmentServiceOptions) {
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
		config: Awaited<ReturnType<InvestmentPacketService["configuration"]>>,
		signal?: AbortSignal,
	) {
		if (!same(config, await this.configuration())) deny("revision_mismatch");
		if (signal?.aborted) deny("cancelled");
	}
	private async fetchBound(
		reference: ArtifactRef,
		config: Awaited<ReturnType<InvestmentPacketService["configuration"]>>,
		who: SourcePrincipal,
		operation: "read" | "export",
		signal?: AbortSignal,
	) {
		if (signal?.aborted) deny("cancelled");
		if (
			who.customerId !== config.task.scope.customerId ||
			who.employeeId !== config.task.scope.employeeId ||
			!who.scopes.includes("investment:read") ||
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
		const ref = investmentRefSchema.parse(reference),
			config = await this.configuration();
		if (!sameRef(ref, config.task)) deny("revision_mismatch");
		const snapshots: Awaited<ReturnType<InvestmentPacketService["fetchBound"]>>[] = [];
		let size = 0;
		for (const input of config.task.inputs) {
			const snapshot = await this.fetchBound(input, config, who, operation, signal);
			if ((size += snapshot.bytes.byteLength) > 8_000_000) deny("source_limit");
			snapshots.push(snapshot);
		}
		const text = (ref: { id: string; revision: string }) =>
			snapshots.find((s) => sameRef(s.source.artifact, ref))!.text;
		const inputs = parseInvestmentInputs(
			json(text(config.planSourceRef)),
			json(text(config.corpusSourceRef)),
			json(text(config.policySourceRef)),
		);
		if (
			inputs.plan.requiredSpecialists.some(
				(row) =>
					row.scope.customerId !== config.task.scope.customerId || row.scope.assetId !== config.task.scope.assetId,
			)
		)
			deny("upstream_scope_mismatch");
		await this.assertCurrent(config, signal);
		return { config, snapshots, ...inputs };
	}
	private publicPacket(packet: Awaited<ReturnType<InvestmentPacketService["load"]>>) {
		return {
			taskRef: { id: packet.config.task.id, revision: packet.config.task.revision },
			sourceArtifact: packet.snapshots.find((s) => sameRef(s.source.artifact, packet.config.corpusSourceRef))!.source,
			sourceArtifacts: packet.snapshots.map((s) => s.source),
		};
	}
	private async deliver<T>(
		packet: Awaited<ReturnType<InvestmentPacketService["load"]>>,
		value: T,
		signal?: AbortSignal,
	) {
		if ((await this.options.contentGuard(reviewJson(value))) !== true) deny("unsafe_content");
		await this.assertCurrent(packet.config, signal);
		for (const snapshot of packet.snapshots) this.fresh(snapshot.source.evidence.asOf);
		return value;
	}
	private evidence(packet: Awaited<ReturnType<InvestmentPacketService["load"]>>, input: unknown) {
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
				capitalApproval: false as const,
			},
			signal,
		);
	}
	async calculate(reference: unknown, view: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const selected = z.enum(["decision", "bid", "portfolio"]).parse(view);
		const packet = await this.load(reference, who, "read", signal);
		const investment = reconcileInvestment(packet.plan, packet.corpus, packet.policy);
		return this.deliver(packet, { ...this.publicPacket(packet), view: selected, investment }, signal);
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
		if (bytes.toString("utf8") !== section.text) deny("invalid_source_text");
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
		const workRevision = investmentRefSchema.shape.revision.parse(revision);
		const packet = await this.load(reference, who, "export", signal);
		const investment = buildInvestmentPacket(packet.plan, packet.corpus, packet.policy, proposal);
		const evidenceIds = packet.snapshots.map((s) => s.source.evidence.id);
		const identity = createHash("sha256").update(reviewJson(packet.config.task.scope)).digest("hex");
		const assumptionId = `assumption.investment.${identity}`;
		const finding = (key: unknown, value: string, unit: string, reason: string) => ({
			id: `finding.investment.${createHash("sha256").update(reviewJson(key)).digest("hex")}`,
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
				id: `work.investment.${identity}`,
				revision: workRevision,
				uri: `urn:shaleyeah:investment:${identity}:${encodeURIComponent(workRevision)}`,
			},
			status: investment.status === "ready-for-review" ? "ready_for_review" : "blocked",
			inputs: packet.config.task.inputs,
			evidence: packet.snapshots.map((s) => s.source.evidence),
			findings: [
				...investment.mandateChecks.map((row) =>
					finding(
						["mandate", row.metricId],
						row.result,
						"declared-mandate-comparison",
						"Conditional supplied-value comparison in matching units, periods and valuation basis; no investment suitability or professional conclusion",
					),
				),
				...(investment.bid.totalSpend === null || investment.bid.currency === null
					? []
					: [
							finding(
								"total-spend",
								investment.bid.totalSpend,
								investment.bid.currency,
								"Exact sum of declared price and required cost amounts; no capital or transaction authority",
							),
						]),
				...(investment.portfolio.afterFraction === null
					? []
					: [
							finding(
								"after-concentration",
								investment.portfolio.afterFraction,
								"declared-exposure-fraction",
								"Exact declared group exposure divided by total exposure after the proposed addition; no inferred synergy or verified valuation",
							),
						]),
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
			review: { status: "unreviewed", decisionRefs: [] },
		});
		if (work.kind !== "work-product") deny("invalid_work");
		return this.deliver(packet, { ...this.publicPacket(packet), work, investment }, signal);
	}
	private async source(reference: unknown, operation: "read" | "export", who: SourcePrincipal, signal?: AbortSignal) {
		const ref = investmentRefSchema.parse(reference),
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
