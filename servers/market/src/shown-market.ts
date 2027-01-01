/** Prices and scenarios as the employee reads them. The packet for the review keeps every exact value. */
import { type buildMarketScenario, meanOf } from "./market-scenario.js";
import type { MarketScenarioService } from "./market-service.js";

type Market = ReturnType<typeof buildMarketScenario>;
type Row = Market["comparison"]["rows"][number];
type Series = Market["seriesMetadata"][number];

const WHAT_IT_IS: Record<Series["basis"], string> = {
	"spot-benchmark": "The benchmark, a price at a trading place",
	realized: "What the operator was paid",
	"regional-average": "A published average of all producers of a region, and not the operator's price",
	forward: "A price for a later delivery",
	"heat-content": "The published heat content of gas, and no price",
};
const WRONG: Record<string, string> = {
	series_missing: "The mandate names a price series that no source has",
	commodity_mismatch: "A series is about another product",
	price_basis_mismatch: "A series is of another kind, such as a benchmark where the operator's price belongs",
	frequency_mismatch: "A series has daily prices where monthly ones are asked for, or the other way round",
	region_mismatch: "The operator's price belongs to another region than the mandate",
	unit_mismatch: "A unit cannot be compared with that of the mandate",
	vintage_unavailable: "Prices were published after the day of the comparison, or after they were retrieved",
	future_observation: "There is a price for a time that had not ended yet",
	observation_stale: "A price is older than the operator allows",
	conversion_unavailable: "There is gas in Mcf without a heat content for its place and time",
	numeric_unavailable: "A number is too large or too small to calculate with",
	incomplete_period_coverage: "At least one period has no price on one side",
	assumption_vintage_unavailable: "The scenarios are dated after the comparison",
	scenario_missing: "The mandate asks for a scenario that the operator did not write",
	scenario_basis_mismatch: "A scenario is for another product, region or unit",
};
const WHY_THEY_DIFFER =
	"No supplied source says why the prices differ. A statement or a contract of the operator could show it";
const WHICH_IS_LIKELY =
	"It is unknown which scenario is the most likely one. They are assumptions of the operator, without a probability, and no forecast";
const WHO_DECIDES = "It is unknown whether to hedge, sell or buy. The commercial owner decides it";

const inWords = (code: string) => `${WRONG[code] ?? code} (${code})`;
const digitsOf = (unit: string) => (unit === "USD/bbl" ? 2 : 3);

/** Words for the numbers of one comparison. A negative difference was read the other way round. */
function wordsOf({ comparison, frequency, seriesMetadata }: Market) {
	const amount = (value: number) => Math.abs(value).toFixed(digitsOf(comparison.unit));
	const price = (value: number) => value.toFixed(digitsOf(comparison.unit));
	const from = (difference: number) => `${amount(difference)} ${difference < 0 ? "less" : "more"}`;
	const unitOf = (name: string) => seriesMetadata.find(({ id }) => id === name)?.unit;
	/** With the price as it was reported, if that was in another unit. */
	const reported = (value: number, native: number | null, name: string) =>
		unitOf(name) === comparison.unit || native === null
			? price(value)
			: `${price(value)} (${native} ${unitOf(name)} before the conversion)`;
	const periods = (count: number) => `${count} ${frequency === "monthly" ? "month" : "day"}${count === 1 ? "" : "s"}`;
	return { amount, price, from, reported, periods };
}

function shownPrice(market: Market, row: Row) {
	const { from, reported, price } = wordsOf(market);
	const { benchmarkSeriesId, realizedSeriesId, regional } = market.comparison;
	const { benchmarkValue, benchmarkNativeValue, realizedValue, realizedNativeValue, differential } = row;
	const others = regional?.rows.find(({ period }) => period === row.period);
	const benchmark = benchmarkValue === null ? null : reported(benchmarkValue, benchmarkNativeValue, benchmarkSeriesId);
	const noAverage = others && others.value === null ? ". No regional average was published" : "";
	if (realizedValue === null)
		return `${row.period}: the operator has no price${benchmark ? `. The benchmark ${benchmarkSeriesId} was ${benchmark}` : ""}${noAverage}`;
	const paid = `${row.period}: the operator was paid ${reported(realizedValue, realizedNativeValue, realizedSeriesId)}`;
	const against = [
		...(differential === null ? [] : [`${from(differential)} than the benchmark ${benchmarkSeriesId} (${benchmark})`]),
		...(regional && others?.operatorMinusRegion != null && others.value !== null
			? [`${from(others.operatorMinusRegion)} than the regional average ${regional.seriesId} (${price(others.value)})`]
			: []),
	];
	return `${paid}${against.length ? `, ${against.join(" and ")}` : ""}${differential === null ? ". The benchmark has no price" : ""}${noAverage}`;
}

/** The average was made up in nine of ten answers, because no result had one. Without that of the benchmark: three rounded
 * numbers do not add up, and answers corrected one of them. */
function shownAverage(market: Market) {
	const { from, price, periods } = wordsOf(market);
	const { rows, coverage, meanDifferential } = market.comparison;
	const paid = meanOf(rows.map(({ realizedValue }) => realizedValue));
	if (meanDifferential === null || paid === null)
		return `There is no average price and no average difference, because a price is missing for ${coverage.missing.join(", ")}`;
	return `Over these ${periods(rows.length)} the operator was paid ${price(paid)} on average. That is ${from(meanDifferential)} than the benchmark`;
}

function shownRegion(market: Market) {
	const { amount, periods } = wordsOf(market);
	const { region, comparison } = market;
	const { regional } = comparison;
	const more = (regional?.rows ?? []).flatMap(({ operatorMinusRegion }) =>
		operatorMinusRegion === null ? [] : [-operatorMinusRegion],
	);
	if (!regional || !more.length)
		return `It is unknown what others in ${region} were paid, because no average was supplied`;
	const [least, most] = [Math.min(...more), Math.max(...more)];
	const than = (value: number) => `${amount(value)} ${value < 0 ? "less" : "more"}`;
	const isOneWay = least >= 0 || most <= 0;
	const range = [amount(least), amount(most)].sort((a, b) => Number(a) - Number(b));
	const how = isOneWay
		? `In each of the ${periods(more.length)} with a published average they were paid ${most > 0 ? "more" : "less"} than the operator, by ${range.join(" to ")}`
		: `They were paid more in ${periods(more.filter((value) => value > 0).length)} and less in ${more.filter((value) => value < 0).length}, between ${than(most)} and ${than(least)}`;
	const average =
		regional.meanOperatorMinusRegion === null
			? `No average was published for ${regional.missing.join(", ")}, so there is no average difference`
			: `On average ${than(-regional.meanOperatorMinusRegion)}`;
	if (least === 0 && most === 0)
		return `Others in ${regional.location} were paid the same on average, in each of the ${periods(more.length)} with a published average`;
	return `Others in ${regional.location} were not paid the same. ${how}. ${average}. It is an average of all producers, and no price of a single one`;
}

/** The price of one scenario was taken for the benchmark of another: "WTI at 45" got the scenario that gives 45. */
function atAnotherBenchmark(market: Market) {
	const { price } = wordsOf(market);
	const assumed = market.scenarios.flatMap(({ benchmarkPriceAssumption: value }) =>
		value === null ? [] : [price(value)],
	);
	const only = assumed.length ? `The scenarios have the benchmark at ${assumed.join(", ")} only. ` : "";
	return `${only}It is unknown what the operator would get if the benchmark were at another price, and nobody calculates it. The operator has to write a scenario for it`;
}

function shownScenario(market: Market, scenario: Market["scenarios"][number]) {
	const { amount, from, price } = wordsOf(market);
	const { meanDifferential: measured } = market.comparison;
	const { id, period, benchmarkPriceAssumption, basisDifferentialAssumption: assumed, rationale, reason } = scenario;
	const name = { scenario: id, ...(period ? { period } : {}) };
	if (scenario.price === null || benchmarkPriceAssumption === null || assumed === null)
		return { ...name, assumes: `No price: ${inWords(reason ?? "numeric_unavailable")}` };
	const beside = () => {
		if (measured === null) return "There is no average difference of the past to compare it with";
		const was = `On average the operator was paid ${from(measured)} than the benchmark`;
		const apart = Math.abs(assumed) - Math.abs(measured);
		return Math.sign(assumed) === Math.sign(measured) && apart !== 0
			? `${was}, so this difference is ${amount(apart)} ${apart < 0 ? "smaller" : "larger"}`
			: was;
	};
	return {
		...name,
		assumes: `The benchmark at ${price(benchmarkPriceAssumption)}, and the operator ${from(assumed)}. That gives ${price(scenario.price)}`,
		...(rationale ? { reasonOfTheOperator: rationale } : {}),
		besideThePast: beside(),
	};
}

/** Whose heat content turned Mcf into MMBtu. A published one describes gas that consumers receive. */
function shownConversion({ comparison, seriesMetadata }: Market) {
	const { benchmarkSeriesId, realizedSeriesId, regional, unit } = comparison;
	const converted = seriesMetadata.filter(
		(item) => [benchmarkSeriesId, realizedSeriesId, regional?.seriesId].includes(item.id) && item.unit !== unit,
	);
	if (!converted.length) return {};
	const whose = converted.some(({ heatContent }) => heatContent)
		? "the operator's own heat content"
		: "a published average heat content, and not the operator's own measurement";
	return { conversion: `${converted.map(({ id }) => id).join(" and ")} was converted to ${unit} with ${whose}` };
}

export function shownCalculation(calculated: Awaited<ReturnType<MarketScenarioService["calculate"]>>) {
	const { market, ...provenance } = calculated;
	return {
		...provenance,
		about: `${market.commodity} in ${market.region}, ${market.frequency} prices`,
		unit: `${market.comparison.unit}, rounded. The packet holds the exact values`,
		asOf: `${market.asOf.slice(0, 10)}. No later price is in here`,
		whatIsWrong: market.blockers.length ? market.blockers.map(inWords) : "none",
		onAverage: shownAverage(market),
		prices: market.comparison.rows.map((row) => shownPrice(market, row)),
		inTheRegion: shownRegion(market),
		...shownConversion(market),
		whyTheyDiffer: WHY_THEY_DIFFER,
		scenarios: market.scenarios.map((scenario) => shownScenario(market, scenario)),
		whichScenarioIsLikely: WHICH_IS_LIKELY,
		ifTheBenchmarkWereAtAnotherPrice: atAnotherBenchmark(market),
		whoDecides: WHO_DECIDES,
		limitations: market.limitations.length ? market.limitations : "none",
	};
}

/** The same, with what each series is. Answers stopped here when the prices stood only in the other result. */
export function shownInputs(inputs: Awaited<ReturnType<MarketScenarioService["inspect"]>>) {
	const { mandate, series, ...calculated } = inputs;
	return {
		...shownCalculation(calculated),
		periods: mandate.requiredPeriods,
		series: series.map(({ id, basis, location, unit, vintage, retrievedAt }) => ({
			name: id,
			whatItIs: WHAT_IT_IS[basis],
			place: location,
			unit,
			published: vintage?.slice(0, 10) ?? "unknown",
			retrieved: retrievedAt.slice(0, 10),
		})),
	};
}
