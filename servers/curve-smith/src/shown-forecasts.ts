/** A forecast as the employee reads it. The packet for the review keeps every value as it was calculated. */
import type { NumericMetric } from "./arps.js";
import type { ProductionForecastService } from "./forecast-service.js";

type Returned<Name extends "inspect" | "calculate" | "compare"> = Awaited<ReturnType<ProductionForecastService[Name]>>;
type Forecast = Returned<"compare">["forecasts"][number];
type Shown = number | { unavailable: string };

const MOST_LIMITATIONS = 8;
const WHOLE_FROM = 100;
const amount = (value: number) => (Math.abs(value) < WHOLE_FROM ? Number(value.toPrecision(3)) : Math.round(value));
const rate = (value: number) => Number(value.toPrecision(4));
const share = (value: number) => Number(value.toPrecision(3));
const percent = (value: number) => share(value * 100);

const shown = (metric: NumericMetric, round: (value: number) => number): Shown =>
	metric.status === "available" ? round(metric.value) : { unavailable: metric.reason };
/** A model called b = 0 a constant rate and b = 1 an exponential decline. */
const declineOf = (bFactor: number) => (bFactor === 0 ? "exponential" : bFactor === 1 ? "harmonic" : "hyperbolic");

const WHY_IT_ENDS = {
	horizon: "at the horizon",
	economic_limit: "at the economic limit",
	initial_rate_at_or_below_limit: "because it starts at or below the economic limit",
};

/** The sum of what the wells still produce. Nobody else calculates it, and people ask for exactly that. */
function together({ remaining }: Forecast): NumericMetric {
	const volumes = remaining.map(({ cumulativeProduction }) => cumulativeProduction.value);
	return volumes.includes(null)
		? { status: "unavailable", value: null, reason: "not_available_for_every_well" }
		: { status: "available", value: volumes.reduce<number>((sum, volume) => sum + volume!, 0) };
}

function stillToCome(forecast: Forecast) {
	// Without its unit, a time of 32.99 was read as a rate.
	const after = (time: number) => `after ${rate(time)} ${forecast.modeled.timeBasis.unit}s`;
	return {
		meaning:
			"What a well produces after its last measured rate, until the curve reaches the economic limit or the horizon. A curve can end before the last measured rate: then nothing is left by this forecast, although the well still produced",
		allWellsTogether: shown(together(forecast), amount),
		wells: forecast.remaining.map(({ wellRef, interval, cumulativeProduction }, index) => {
			const curve = forecast.modeled.wells[index].interval;
			return {
				well: wellRef.id,
				volume: shown(cumulativeProduction, amount),
				...(interval ? { lastMeasured: after(interval.start) } : {}),
				...(curve ? { curveEnds: `${after(curve.end)}, ${WHY_IT_ENDS[curve.reason]}` } : {}),
			};
		}),
	};
}

function sinceFirstMeasurement({ modeled }: Forecast) {
	return {
		meaning:
			"The average of one well from its first measured rate on, with everything that it has already produced. It is no total of the wells, and it is not what is still to come",
		averagePerWell: shown(modeled.cumulativeProduction, amount),
		curve: modeled.forecast.map((point) => ({
			time: point.time,
			rate: rate(point.rate),
			volume: amount(point.cumulativeProduction),
		})),
		wells: modeled.wells.map(({ wellRef, fit, cumulativeProduction }) => ({
			well: wellRef.id,
			volume: shown(cumulativeProduction, amount),
			...(fit ? { initialRate: rate(fit.initialRate), nominalDecline: share(fit.nominalDecline) } : {}),
		})),
	};
}

function errors({ validation, quality: { status, thresholds } }: Forecast) {
	return {
		meaning:
			"The distance between the curve and the measured rates, in percent of the highest rate of the well. The held-out rates were not used for the fit. Lower is closer",
		check: status,
		limits: {
			trainingPercent: percent(thresholds.maxFitRelativeRmse),
			heldOutPercent: percent(thresholds.maxHoldoutRelativeRmse),
			trainedOn: thresholds.minimumTrainingObservations,
			heldOutCount: thresholds.minimumHoldoutObservations,
		},
		wells: validation.map(({ wellRef, fitRelativeRmse, relativeRmse, trainingCount, holdoutCount, status }) => ({
			well: wellRef.id,
			trainingPercent: shown(fitRelativeRmse, percent),
			heldOutPercent: shown(relativeRmse, percent),
			trainedOn: trainingCount,
			heldOutCount: holdoutCount,
			check: status,
		})),
	};
}

function shownForecast(forecast: Forecast) {
	const { reference, definition, modeled } = forecast;
	return {
		reference,
		decline: declineOf(definition.bFactor),
		bFactor: definition.bFactor,
		bComesFrom: "the engineer's declaration, and not from the data",
		units: { time: modeled.timeBasis.unit, rate: modeled.rateUnit, volume: modeled.volumeUnit },
		fitUntil: definition.fitUntil,
		horizon: definition.horizon,
		economicLimitRate: definition.economicLimitRate,
		stillToCome: stillToCome(forecast),
		sinceFirstMeasurement: sinceFirstMeasurement(forecast),
		errors: errors(forecast),
		uncertainty: "Nobody has modeled it. There is no range, P10, P50 or P90",
	};
}

function less(a: NumericMetric, b: NumericMetric): Shown {
	return a.value === null || b.value === null
		? { unavailable: "one_forecast_has_no_value" }
		: amount(a.value - b.value);
}

/** Every other forecast minus the first one. A model that subtracted by itself got it wrong. The numbers stand under
 * `otherMinusFirst`, because one of them was given as a volume that is still to come. */
function difference(first: Forecast, other: Forecast) {
	const at = new Map(first.modeled.forecast.map((point) => [point.time, point]));
	const otherMinusFirst = {
		stillToComeFromAllWells: less(together(other), together(first)),
		stillToCome: other.remaining.map(({ wellRef, cumulativeProduction }, index) => ({
			well: wellRef.id,
			volume: less(cumulativeProduction, first.remaining[index].cumulativeProduction),
		})),
		averagePerWellSinceFirstMeasurement: less(other.modeled.cumulativeProduction, first.modeled.cumulativeProduction),
		curve: other.modeled.forecast.flatMap((point) => {
			const base = at.get(point.time);
			if (!base) return [];
			const volume = amount(point.cumulativeProduction - base.cumulativeProduction);
			return [{ time: point.time, rate: rate(point.rate - base.rate), volume }];
		}),
	};
	return { first: first.reference.id, other: other.reference.id, otherMinusFirst };
}

/** In how many wells which forecast is the closest to the rates that no forecast was fitted to. In words, because a model read a
 * count of no wells as an error of zero. */
function closestToTheHeldOutRates(forecasts: Forecast[]) {
	const errorsOf = (index: number) =>
		forecasts.map(({ validation }) => validation[index].relativeRmse.value ?? Infinity);
	const best = forecasts[0].validation.map((_, index) => {
		const found = errorsOf(index);
		const lowest = Math.min(...found);
		return Number.isFinite(lowest) ? found.indexOf(lowest) : -1;
	});
	const named = forecasts.flatMap(({ reference }, index) => {
		const wells = best.filter((winner) => winner === index).length;
		return wells ? [`${reference.id} in ${wells} of ${best.length} wells`] : [];
	});
	return named.join(", ") || "No forecast has a held-out error";
}

export function shownCalculation({ calculation, ...origin }: Returned<"calculate">) {
	return { ...origin, calculation: shownForecast(calculation) };
}

export function shownComparison({ forecasts, taskRef, sourceArtifacts, ...rest }: Returned<"compare">) {
	const [first, ...others] = forecasts;
	return {
		taskRef,
		forecasts: forecasts.map(shownForecast),
		differences: others.map((other) => difference(first, other)),
		closestToTheHeldOutRates: closestToTheHeldOutRates(forecasts),
		...("periods" in rest ? { periods: rest.periods } : {}),
		sourceArtifacts,
	};
}

export function shownInputs({ taskRef, sourceArtifacts, history, basis, forecasts, ...rest }: Returned<"inspect">) {
	const { observationKind: _, ...shownHistory } = history;
	const { limitations, ...shownBasis } = basis;
	const periods = "periods" in rest ? { periods: rest.periods } : {};
	return {
		taskRef,
		history: {
			...shownHistory,
			rates: "periods" in periods ? "monthly volumes per producing day" : "measured rates",
		},
		...periods,
		basis: {
			...shownBasis,
			limitations: limitations.slice(0, MOST_LIMITATIONS),
			...(limitations.length > MOST_LIMITATIONS ? { moreLimitations: limitations.length - MOST_LIMITATIONS } : {}),
		},
		forecasts: forecasts.map((forecast) => ({ ...forecast, decline: declineOf(forecast.bFactor) })),
		// "No results" was read as "nobody has calculated them yet".
		howToGetTheirResults:
			"Call compare_forecasts with these IDs. It calculates the volumes, errors and differences at once, and nobody has to do anything before",
		sourceArtifacts,
	};
}
