import { createHash } from "node:crypto";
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
	workIdentity,
} from "@shaleyeah/sdk";
import type { z } from "zod";
import {
	buildMarketScenario,
	mandatedSeries,
	marketAssumptionsSchema,
	marketMandateSchema,
	marketSeriesSchema,
	parseMarketScenarioInputs,
	publishedSeriesSchema,
} from "./market-scenario.js";

/** The settings that name the mandate, the price series and the operator's assumptions. */
export const references = ["mandateSourceRef", "seriesSourceRef", "assumptionsSourceRef"] as const;
/** The three files of the operator, and up to 13 files of published series. */
export const MAX_SOURCES = 16;
type SourceName = (typeof references)[number];

export class MarketServiceError extends Error {
	constructor(public readonly code: string) {
		super(`Market source work blocked: ${code}`);
		this.name = "MarketServiceError";
	}
}
function deny(code: string): never {
	throw new MarketServiceError(code);
}
const hash = (value: unknown) => createHash("sha256").update(reviewJson(value)).digest("hex");
function calculationProposal(mandate: z.infer<typeof marketMandateSchema>) {
	return {
		version: "0.1.0",
		title: "Supplied market comparison and scenarios",
		summary:
			"Arithmetic over the supplied dated observations and explicit operator scenarios. Commercial use requires human review.",
		evidenceSeriesIds: mandatedSeries(mandate),
		scenarioIds: mandate.requiredScenarioIds,
		limitations: [],
	};
}

type Packet = Awaited<ReturnType<MarketScenarioService["load"]>>;

/** Compares the supplied price series and applies the operator's scenarios. `market-scenario.ts` does the arithmetic. */
export class MarketScenarioService extends TaskSourceService<SourceName> {
	private readonly now: () => number;
	constructor(options: TaskSourceOptions) {
		super(options, {
			references,
			maxSources: MAX_SOURCES,
			formats: ["json"],
			scopes: ["market:read", "source:read"],
			refuse: (code) => new MarketServiceError(code),
			check: ({ task }) => {
				if (!task.requiredCapabilities.includes("market.scenario")) deny("capability_mismatch");
			},
		});
		const { clock = () => new Date() } = options;
		this.now = () => clock().getTime();
	}
	private async load(reference: unknown, who: SourcePrincipal, operation: SourceUse, signal?: AbortSignal) {
		const packet = await this.sources.load(reference, who, operation, signal);
		const valid = <T>(source: BoundSource, schema: z.ZodType<T>): T => {
			const parsed = schema.safeParse(this.sources.json(source));
			return parsed.success ? parsed.data : deny("invalid_content");
		};
		const content = <T>(name: SourceName, schema: z.ZodType<T>) => valid(this.sources.named(packet, name), schema);
		const mandate = content("mandateSourceRef", marketMandateSchema);
		const own = content("seriesSourceRef", marketSeriesSchema);
		const published = packet.snapshots
			.filter(({ source }) => !references.some((name) => sameRef(source.artifact, packet.config[name])))
			.flatMap((source) => valid(source, publishedSeriesSchema).series);
		const series = { ...own, series: [...own.series, ...published] };
		const assumptions = content("assumptionsSourceRef", marketAssumptionsSchema);
		try {
			parseMarketScenarioInputs({ mandate, series, assumptions, proposal: calculationProposal(mandate) });
		} catch {
			return deny("invalid_content");
		}
		if (Date.parse(mandate.asOf) > this.now()) deny("invalid_analysis_time");
		// A price that was retrieved tomorrow is wrong, however current the file around it is.
		const retrieved = [
			...packet.snapshots.map(({ source }) => source.retrievedAt),
			...series.series.map(({ retrievedAt }) => retrievedAt),
		];
		if (retrieved.some((time) => Date.parse(time) > this.now())) deny("invalid_source_time");
		return { ...packet, mandate, series, assumptions };
	}
	/** What every result says about where it comes from. `sourceArtifact` is the price series. */
	private origin(packet: Packet) {
		return {
			...this.sources.provenance(packet),
			sourceArtifact: this.sources.named(packet, "seriesSourceRef").source,
		};
	}
	async inspect(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		return this.sources.deliver(
			packet,
			{
				...this.origin(packet),
				mandate: packet.mandate,
				series: packet.series.series.map(({ observations, ...metadata }) => ({
					...metadata,
					observationCount: observations.length,
				})),
				scenarios: packet.assumptions.scenarios.map((item) => ({
					id: item.id,
					period: item.period,
					region: item.region,
					unit: item.unit,
				})),
				reviewStatus: "unreviewed",
				commercialAuthority: false,
			},
			signal,
		);
	}
	async calculate(reference: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const packet = await this.load(reference, who, "read", signal);
		const market = buildMarketScenario({
			mandate: packet.mandate,
			series: packet.series,
			assumptions: packet.assumptions,
			proposal: calculationProposal(packet.mandate),
		});
		return this.sources.deliver(packet, { ...this.origin(packet), market }, signal);
	}
	async draft(reference: unknown, proposal: unknown, revision: unknown, who: SourcePrincipal, signal?: AbortSignal) {
		const workRevision = exactRefSchema.shape.revision.parse(revision),
			packet = await this.load(reference, who, "export", signal);
		const market = buildMarketScenario({
			mandate: packet.mandate,
			series: packet.series,
			assumptions: packet.assumptions,
			proposal,
		});
		const evidenceIds = packet.snapshots.map((item) => item.source.evidence.id),
			identity = workIdentity(packet.config.task);
		const assumptionId = `assumption.market.${identity}`;
		const finding = (name: string, value: number | null, reason: string | null) =>
			value === null
				? {
						id: `finding.market.${hash([identity, name])}`,
						basis: "unknown",
						value: null,
						unit: packet.mandate.targetUnit,
						evidenceIds: [],
						assumptionIds: [],
						reason: reason ?? "Required market comparison or scenario input is unavailable",
					}
				: {
						id: `finding.market.${hash([identity, name])}`,
						basis: "assumed",
						value,
						unit: packet.mandate.targetUnit,
						evidenceIds,
						assumptionIds: [assumptionId],
						reason:
							"Arithmetic uses the supplied period selection, native source values and operator conversion/scenario assumptions; human commercial review is required",
					};
		const work = draftedWork({
			subject: "market",
			task: packet.config.task,
			revision: workRevision,
			evidence: packet.snapshots.map((item) => item.source.evidence),
			findings: [
				finding("mean-differential", market.comparison.meanDifferential, null),
				...market.scenarios.map((item) => finding(`scenario.${item.id}`, item.price, item.reason)),
			],
			assumptions: [
				{
					id: assumptionId,
					statement:
						"The operator supplies region/period selection, heat-content conversion and future commercial assumptions. The original observations and units remain in the market packet; no scenario is an observed or licensed forward price.",
					evidenceIds,
				},
			],
			uncertainty:
				"Source metadata and heat content are operator-attested. Scenario values require the commercial owner's exact human review; this packet grants no trade, contract, bid or capital authority.",
			blockers: market.blockers.map((code) => ({ code: "missing_input", message: code, references: [] })),
		});
		return this.sources.deliver(packet, { ...this.origin(packet), work, market }, signal);
	}
}
