import { z } from "zod";

const id = z
	.string()
	.min(1)
	.max(128)
	.regex(/^[A-Za-z0-9_.:/-]+$/);
const label = z
	.string()
	.min(1)
	.max(256)
	.refine((value) => value.trim().length > 0);
const frequency = z.enum(["daily", "monthly"]);
const unit = z.enum(["USD/bbl", "USD/MMBtu", "USD/Mcf"]);
const period = z.string().min(7).max(10);
const sourceUri = z
	.string()
	.min(1)
	.max(2048)
	.refine((value) => {
		if (/^urn:[A-Za-z0-9_.:/-]+$/.test(value)) return true;
		try {
			const parsed = new URL(value);
			return (
				["https:", "http:"].includes(parsed.protocol) &&
				!parsed.username &&
				!parsed.password &&
				!parsed.search &&
				!parsed.hash
			);
		} catch {
			return false;
		}
	});
export const marketMandateSchema = z
	.object({
		version: z.literal("0.1.0"),
		commodity: z.enum(["oil", "gas"]),
		region: label,
		asOf: z.iso.datetime(),
		frequency,
		requiredPeriods: z.array(period).min(1).max(4096),
		benchmarkSeriesId: id,
		realizedSeriesId: id,
		/** What producers of a region were paid on average, as published. Shown beside the operator's price. */
		regionalSeriesId: id.optional(),
		/** The published heat content for gas whose series has none of its own. Naming it is the operator's decision. */
		heatContentSeriesId: id.optional(),
		targetUnit: z.enum(["USD/bbl", "USD/MMBtu"]),
		maxObservationAgeSeconds: z.number().int().min(1).max(31536000),
		maxConversionAgeSeconds: z.number().int().min(1).max(31536000),
		requiredScenarioIds: z.array(id).min(1).max(32),
	})
	.strict();
const heatContentSchema = z
	.object({
		value: z.number().finite().positive(),
		unit: z.literal("MMBtu/Mcf"),
		location: label,
		asOf: z.iso.datetime(),
		validFrom: z.iso.date(),
		validThrough: z.iso.date(),
		sourceUri,
	})
	.strict();
export const marketSeriesSchema = z
	.object({
		version: z.literal("0.1.0"),
		series: z
			.array(
				z
					.object({
						id,
						commodity: z.enum(["oil", "gas"]),
						location: label,
						basis: z.enum(["spot-benchmark", "realized", "forward", "regional-average", "heat-content"]),
						unit: z.enum([...unit.options, "BTU/CF"]),
						frequency,
						retrievedAt: z.iso.datetime(),
						vintage: z.iso.datetime().nullable(),
						sourceUri,
						heatContent: heatContentSchema.nullable(),
						observations: z.array(z.object({ period, value: z.number().finite() }).strict()).max(4096),
					})
					.strict(),
			)
			.max(32),
	})
	.strict();
type SeriesBasis = Series["basis"];
const PUBLISHED: readonly SeriesBasis[] = ["spot-benchmark", "regional-average", "heat-content"];
/** What an import of published data may hold. The operator's own price never comes from a publisher. */
export const publishedSeriesSchema = marketSeriesSchema.refine(({ series }) =>
	series.every(({ basis }) => PUBLISHED.includes(basis)),
);
export const marketAssumptionsSchema = z
	.object({
		version: z.literal("0.1.0"),
		asOf: z.iso.datetime(),
		scenarios: z
			.array(
				z
					.object({
						id,
						period,
						commodity: z.enum(["oil", "gas"]),
						region: label,
						unit,
						benchmarkPrice: z.number().finite(),
						basisDifferential: z.number().finite(),
						rationale: z.string().min(1).max(2048),
					})
					.strict(),
			)
			.max(32),
	})
	.strict();
export const marketProposalSchema = z
	.object({
		version: z.literal("0.1.0"),
		title: z.string().min(1).max(512),
		summary: z.string().min(1).max(8000),
		evidenceSeriesIds: z.array(id).min(1).max(32),
		scenarioIds: z.array(id).min(1).max(32),
		limitations: z.array(z.string().min(1).max(2048)).max(32),
	})
	.strict();
/** What the employee writes. Market takes the series and the scenarios from the mandate, so that a model never picks
 * or copies them. */
export const marketDraftSchema = marketProposalSchema.pick({ title: true, summary: true, limitations: true });
const inputSchema = z
	.object({
		mandate: marketMandateSchema,
		series: marketSeriesSchema,
		assumptions: marketAssumptionsSchema,
		proposal: marketProposalSchema,
	})
	.strict();
export type MarketScenarioInput = z.infer<typeof inputSchema>;
type Mandate = MarketScenarioInput["mandate"];
export type Series = z.infer<typeof marketSeriesSchema>["series"][number];
export class MarketScenarioError extends Error {
	constructor(public readonly code: string) {
		super(`Market scenario unavailable: ${code}`);
		this.name = "MarketScenarioError";
	}
}
function unique(values: string[], code: string) {
	if (new Set(values).size !== values.length) throw new MarketScenarioError(code);
}
function instant(value: string, kind: "daily" | "monthly") {
	if (kind === "daily") {
		if (!z.iso.date().safeParse(value).success) throw new MarketScenarioError("invalid_period");
		return Date.parse(`${value}T00:00:00.000Z`);
	}
	if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(value)) throw new MarketScenarioError("invalid_period");
	const start = new Date(`${value}-01T00:00:00.000Z`);
	start.setUTCMonth(start.getUTCMonth() + 1);
	return start.getTime() - 1;
}
const location = (value: string) => value.trim().normalize("NFKC").toLowerCase();
/** The series that a mandate uses, each for one purpose. */
export function mandatedSeries(mandate: Mandate): string[] {
	const { benchmarkSeriesId, realizedSeriesId, regionalSeriesId, heatContentSeriesId } = mandate;
	return [benchmarkSeriesId, realizedSeriesId, regionalSeriesId, heatContentSeriesId].filter(
		(name) => name !== undefined,
	);
}
export function parseMarketScenarioInputs(value: unknown): MarketScenarioInput {
	let parsed: MarketScenarioInput;
	try {
		parsed = inputSchema.parse(value);
	} catch {
		throw new MarketScenarioError("invalid_input");
	}
	const { mandate, series, assumptions, proposal } = parsed;
	unique(mandate.requiredPeriods, "ambiguous_period");
	unique(mandate.requiredScenarioIds, "ambiguous_scenario");
	unique(
		series.series.map((item) => item.id),
		"ambiguous_series",
	);
	unique(
		assumptions.scenarios.map((item) => item.id),
		"ambiguous_scenario",
	);
	unique(proposal.evidenceSeriesIds, "ambiguous_evidence");
	unique(proposal.scenarioIds, "ambiguous_scenario");
	for (const value of mandate.requiredPeriods) instant(value, mandate.frequency);
	const mandated = mandatedSeries(mandate);
	if (
		new Set(mandated).size !== mandated.length ||
		mandate.targetUnit !== (mandate.commodity === "gas" ? "USD/MMBtu" : "USD/bbl")
	)
		throw new MarketScenarioError("invalid_mandate");
	for (const item of series.series) {
		unique(
			item.observations.map((row) => row.period),
			"ambiguous_period",
		);
		for (const row of item.observations) instant(row.period, item.frequency);
		if (item.heatContent && item.heatContent.validFrom > item.heatContent.validThrough)
			throw new MarketScenarioError("invalid_conversion_period");
	}
	for (const scenario of assumptions.scenarios)
		instant(scenario.period, scenario.period.length === 7 ? "monthly" : "daily");
	if (
		proposal.evidenceSeriesIds.some((value) => !mandated.includes(value)) ||
		proposal.scenarioIds.some((value) => !mandate.requiredScenarioIds.includes(value))
	)
		throw new MarketScenarioError("unsupported_proposal");
	return parsed;
}

/** Why a series may not be used for its purpose in this mandate. */
function seriesProblems(item: Series | undefined, basis: SeriesBasis, mandate: Mandate): string[] {
	if (!item) return ["series_missing"];
	const asOf = Date.parse(mandate.asOf);
	const retrieved = Date.parse(item.retrievedAt);
	// Without a publication date, the time of retrieval has to show that the values were known.
	const known = item.vintage === null ? retrieved : Date.parse(item.vintage);
	const isHeat = basis === "heat-content";
	const units: string[] = isHeat
		? ["BTU/CF"]
		: [mandate.targetUnit, ...(mandate.commodity === "gas" ? ["USD/Mcf"] : [])];
	const sameRegion = basis !== "realized" || location(item.location) === location(mandate.region);
	const observedBy = Math.min(asOf, retrieved, known);
	const checks: [boolean, string][] = [
		[item.commodity === mandate.commodity, "commodity_mismatch"],
		[item.basis === basis, "price_basis_mismatch"],
		[item.frequency === (isHeat ? "monthly" : mandate.frequency), "frequency_mismatch"],
		[sameRegion, "region_mismatch"],
		[units.includes(item.unit), "unit_mismatch"],
		[known <= asOf && known <= retrieved, "vintage_unavailable"],
		[item.observations.every((row) => instant(row.period, item.frequency) <= observedBy), "future_observation"],
	];
	return checks.flatMap(([valid, code]) => (valid ? [] : [code]));
}

/** MMBtu in one Mcf of a series' gas at a time, or null. The operator's own figure comes before the published one. */
function heatFactor(item: Series, observed: number, mandate: Mandate, published: Series | undefined): number | null {
	const isCurrent = (time: number) => {
		const age = Date.parse(mandate.asOf) - time;
		return age >= 0 && age <= mandate.maxConversionAgeSeconds * 1000;
	};
	const applies = (place: string) => location(place) === location(item.location);
	const day = new Date(observed).toISOString().slice(0, 10);
	const { heatContent: own } = item;
	if (own) {
		const covers = day >= own.validFrom && day <= own.validThrough;
		return applies(own.location) && isCurrent(Date.parse(own.asOf)) && covers ? own.value : null;
	}
	if (!published || !applies(published.location)) return null;
	const month = published.observations.find(({ period }) => period === day.slice(0, 7));
	if (!month || month.value <= 0 || !isCurrent(instant(month.period, "monthly"))) return null;
	// A thousand cubic feet with so many Btu each, counted in millions of Btu.
	return month.value / 1000;
}

/** One value of a series in the unit of the mandate, or the reason why there is none. */
function priceAt(item: Series | undefined, period: string, mandate: Mandate, heat: Series | undefined) {
	const row = item?.observations.find((candidate) => candidate.period === period);
	const native = row?.value ?? null;
	const unavailable = (reason: string | null) => ({ native, value: null, reason });
	if (!item || !row) return unavailable(null);
	const observed = instant(period, item.frequency);
	if (Date.parse(mandate.asOf) - observed > mandate.maxObservationAgeSeconds * 1000)
		return unavailable("observation_stale");
	const factor = item.unit === mandate.targetUnit ? 1 : heatFactor(item, observed, mandate, heat);
	if (factor === null) return unavailable("conversion_unavailable");
	const value = row.value / factor;
	if (!Number.isFinite(value) || (row.value !== 0 && value === 0)) return unavailable("numeric_unavailable");
	return { native, value, reason: null };
}

/** The mean, or null if a value is missing or the sum is too large for a number. */
function meanOf(values: readonly (number | null)[]): number | null {
	const known = values.filter((value) => value !== null);
	if (known.length !== values.length) return null;
	const mean = known.reduce((total, value) => total + value / known.length, 0);
	return Number.isFinite(mean) ? mean : null;
}

const difference = (left: number | null, right: number | null) =>
	left === null || right === null ? null : left - right;

/** What producers of a region were paid on average, against the benchmark and against the operator's price. Each
 * difference says in its name what it compares, because a reader mixes them up. It explains, and decides nothing. */
function regionalComparison(
	item: Series,
	prices: readonly { period: string; benchmarkValue: number | null; realizedValue: number | null }[],
	mandate: Mandate,
	heat: Series | undefined,
) {
	const rows = prices.map(({ period, benchmarkValue, realizedValue }) => {
		const { native, value } = priceAt(item, period, mandate, heat);
		return {
			period,
			nativeValue: native,
			value,
			regionMinusBenchmark: difference(value, benchmarkValue),
			operatorMinusRegion: difference(realizedValue, value),
		};
	});
	return {
		seriesId: item.id,
		location: item.location,
		rows,
		missing: rows.filter((row) => row.value === null).map((row) => row.period),
		meanRegionMinusBenchmark: meanOf(rows.map((row) => row.regionMinusBenchmark)),
		meanOperatorMinusRegion: meanOf(rows.map((row) => row.operatorMinusRegion)),
	};
}

/** What a reader has to know about the published series that a mandate names. */
function publishedLimits(regional: Series | undefined, heat: Series | undefined, prices: (Series | undefined)[]) {
	const converted = prices.some((item) => item?.unit === "USD/Mcf" && !item.heatContent);
	return [
		...(regional
			? [`${regional.id} is a published average for ${regional.location}. It is not the operator's realized price.`]
			: []),
		...(heat && converted
			? [
					`Gas was converted with ${heat.id}, a published average heat content for ${heat.location}. It is not the operator's own measurement.`,
				]
			: []),
	];
}

/** Pure source arithmetic. Source access, task identity and human authority are enforced by the service boundary. */
export function buildMarketScenario(value: unknown) {
	const { mandate, series: bundle, assumptions, proposal } = parseMarketScenarioInputs(value);
	const asOf = Date.parse(mandate.asOf);
	const blockers = new Set<string>();
	/** The named series, if it may serve this purpose. */
	const usable = (name: string | undefined, basis: SeriesBasis) => {
		if (name === undefined) return undefined;
		const item = bundle.series.find((candidate) => candidate.id === name);
		const problems = seriesProblems(item, basis, mandate);
		for (const code of problems) blockers.add(code);
		return problems.length ? undefined : item;
	};
	const benchmark = usable(mandate.benchmarkSeriesId, "spot-benchmark");
	const realized = usable(mandate.realizedSeriesId, "realized");
	const regional = usable(mandate.regionalSeriesId, "regional-average");
	const heat = usable(mandate.heatContentSeriesId, "heat-content");
	const limitations = new Set([
		...proposal.limitations,
		...bundle.series
			.filter((item) => mandatedSeries(mandate).includes(item.id) && item.vintage === null)
			.map((item) => `Upstream publication vintage is unavailable for ${item.id}; retrieval time is separate.`),
		...publishedLimits(regional, heat, [benchmark, realized, regional]),
	]);
	/** A series that may not be used still shows what it holds. */
	const nativeOf = (name: string, period: string) =>
		bundle.series.find((item) => item.id === name)?.observations.find((row) => row.period === period)?.value ?? null;
	const required = (item: Series | undefined, name: string, period: string) => {
		const { value, reason } = priceAt(item, period, mandate, heat);
		if (reason) blockers.add(reason);
		return { native: nativeOf(name, period), value };
	};
	const rows = [...mandate.requiredPeriods].sort().map((period) => {
		const left = required(benchmark, mandate.benchmarkSeriesId, period);
		const right = required(realized, mandate.realizedSeriesId, period);
		let differential = left.value !== null && right.value !== null ? right.value - left.value : null;
		if (differential !== null && !Number.isFinite(differential)) {
			blockers.add("numeric_unavailable");
			differential = null;
		}
		return {
			period,
			benchmarkNativeValue: left.native,
			benchmarkValue: left.value,
			realizedNativeValue: right.native,
			realizedValue: right.value,
			differential,
		};
	});
	const missing = rows.filter((row) => row.differential === null).map((row) => row.period);
	if (missing.length) blockers.add("incomplete_period_coverage");
	const meanDifferential = meanOf(rows.map((row) => row.differential));
	if (meanDifferential === null && !missing.length) blockers.add("numeric_unavailable");
	if (Date.parse(assumptions.asOf) > asOf) blockers.add("assumption_vintage_unavailable");
	const scenarios = mandate.requiredScenarioIds.map((id) => {
		const scenario = assumptions.scenarios.find((item) => item.id === id);
		let price: number | null = null;
		let reason: string | null = null;
		if (!scenario || !proposal.scenarioIds.includes(id)) reason = "scenario_missing";
		else if (
			scenario.commodity !== mandate.commodity ||
			location(scenario.region) !== location(mandate.region) ||
			scenario.unit !== mandate.targetUnit ||
			Date.parse(assumptions.asOf) > asOf
		)
			reason = "scenario_basis_mismatch";
		else {
			price = scenario.benchmarkPrice + scenario.basisDifferential;
			if (!Number.isFinite(price)) {
				reason = "numeric_unavailable";
				price = null;
			}
		}
		if (reason) blockers.add(reason);
		return {
			id,
			period: scenario?.period ?? null,
			unit: mandate.targetUnit,
			basis: "operator-scenario" as const,
			benchmarkPriceAssumption: scenario?.benchmarkPrice ?? null,
			basisDifferentialAssumption: scenario?.basisDifferential ?? null,
			price,
			rationale: scenario?.rationale ?? null,
			reason,
		};
	});
	return {
		version: "0.1.0" as const,
		title: proposal.title,
		commodity: mandate.commodity,
		region: mandate.region,
		asOf: mandate.asOf,
		frequency: mandate.frequency,
		status: blockers.size ? ("blocked" as const) : ("ready-for-review" as const),
		reviewStatus: "unreviewed" as const,
		commercialAuthority: false as const,
		comparison: {
			benchmarkSeriesId: mandate.benchmarkSeriesId,
			realizedSeriesId: mandate.realizedSeriesId,
			unit: mandate.targetUnit,
			rows,
			coverage: { required: rows.length, aligned: rows.length - missing.length, missing },
			meanDifferential,
			...(regional ? { regional: regionalComparison(regional, rows, mandate, heat) } : {}),
		},
		seriesMetadata: bundle.series.map(({ observations: _observations, ...metadata }) => structuredClone(metadata)),
		scenarios,
		proposal: structuredClone(proposal),
		limitations: [...limitations],
		blockers: [...blockers],
	};
}
export type MarketScenario = ReturnType<typeof buildMarketScenario>;
