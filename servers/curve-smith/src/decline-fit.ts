/**
 * The Arps decline that is closest to a well's daily rates, for a b that the engineer declared.
 *
 * It compares rates with rates. Fitting a straight line to transformed rates is simpler, but for b above 0
 * the lowest rates at the end then decide the line, and real shale wells get no usable curve (#1068).
 */
import { log1pRatio } from "./arps.js";

export interface RatePoint {
	elapsedTime: number;
	rate: number;
}
export interface DeclineFit {
	initialRate: number;
	nominalDecline: number;
	/** What the curve gives at each observation. */
	predictions: number[];
}
export type NoFit = "rates_do_not_decline" | "decline_too_steep" | "numeric_range";

const MAX_DECLINE = 1_000_000;
/** Where the search starts, as a decline over the whole history. Anything flatter is found from zero. */
const FLATTEST = 1e-6;
const STEPS_PER_DECADE = 8;
/** Halving this often leaves less than the precision of a number. */
const HALVINGS = 60;

/** For each decline there is one best initial rate, so only the decline has to be searched. `slope` has the
 * sign of the change in the squared error when the decline grows. */
function curveAt(points: readonly RatePoint[], b: number, decline: number) {
	const shape = points.map(({ elapsedTime }) => {
		const x = decline * elapsedTime;
		return Math.exp(-x * log1pRatio(b * x));
	});
	let product = 0,
		square = 0;
	for (const [i, { rate }] of points.entries()) {
		product += rate * shape[i];
		square += shape[i] ** 2;
	}
	const initialRate = product / square;
	let error = 0,
		slope = 0;
	for (const [i, { elapsedTime, rate }] of points.entries()) {
		const missed = rate - initialRate * shape[i];
		error += missed ** 2;
		slope += (missed * elapsedTime * shape[i]) / (1 + b * decline * elapsedTime);
	}
	return { initialRate, error, slope, shape };
}

/** The decline between two others at which the error stops falling. */
function lowest(slopeAt: (decline: number) => number, low: number, high: number): number {
	for (let i = 0; i < HALVINGS; i++) {
		const middle = (low + high) / 2;
		if (slopeAt(middle) < 0) low = middle;
		else high = middle;
	}
	return (low + high) / 2;
}

function bestDecline(points: readonly RatePoint[], b: number): number | NoFit {
	const span = points[points.length - 1].elapsedTime;
	const at = (decline: number) => curveAt(points, b, decline);
	// The whole range first, because an uneven history can have more than one low point.
	const steps = Math.ceil(Math.log10((MAX_DECLINE * span) / FLATTEST) * STEPS_PER_DECADE);
	const tried = [0];
	for (let i = 0; i < steps; i++) tried.push((FLATTEST / span) * 10 ** (i / STEPS_PER_DECADE));
	tried.push(MAX_DECLINE);
	let best = 0,
		error = Number.POSITIVE_INFINITY;
	for (const [i, decline] of tried.entries()) {
		const found = at(decline).error;
		if (found < error) [best, error] = [i, found];
	}
	const { slope } = at(tried[best]);
	if (best === 0 && slope >= 0) return slope > Number.EPSILON * points.length * span ? "rates_do_not_decline" : 0;
	if (best === tried.length - 1 && slope <= 0) return "decline_too_steep";
	const [low, high] = slope < 0 ? [best, best + 1] : [best - 1, best];
	return lowest((decline) => at(decline).slope, tried[low], tried[high]);
}

/** The points start at time zero, are in order and have positive rates. */
export function fitDecline(points: readonly RatePoint[], b: number): DeclineFit | NoFit {
	const highest = Math.max(...points.map(({ rate }) => rate));
	const scaled = points.map(({ elapsedTime, rate }) => ({ elapsedTime, rate: rate / highest }));
	const nominalDecline = bestDecline(scaled, b);
	if (typeof nominalDecline === "string") return nominalDecline;
	const { initialRate: start, shape } = curveAt(scaled, b, nominalDecline);
	const initialRate = start * highest;
	if (!Number.isFinite(initialRate) || initialRate <= 0) return "numeric_range";
	return { initialRate, nominalDecline, predictions: shape.map((value) => value * start) };
}
