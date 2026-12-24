import {
	type ModelRuntime,
	noNote,
	noNoteRequested,
	type ReviewerNote,
	ServerFactory,
	type ServerRuntimeOptions,
	verifyModelOwner,
	writeReviewerNote,
} from "@shaleyeah/sdk";
import { z } from "zod";
import { calculateForecast, forecastInputSchema } from "./arps.js";
import type { ForecastEmployeeOptions } from "./employee-tools.js";
import { generateTypeCurve, typeCurveInputSchema } from "./type-curve.js";

export interface CurveSmithOptions extends ServerRuntimeOptions, ForecastEmployeeOptions {
	/** The host's model for optional notes. A tool argument can neither select it nor change it. */
	modelRuntime?: ModelRuntime;
}

async function interpret(
	result: ReturnType<typeof generateTypeCurve>,
	runtime: ModelRuntime | undefined,
	signal?: AbortSignal,
): Promise<ReviewerNote> {
	if (result.status !== "available") return noNote("calculation_unavailable");
	// Send a numeric summary, never raw histories, formation text or source identifiers.
	const summary = {
		product: result.product,
		rateUnit: result.rateUnit,
		timeBasis: result.timeBasis,
		horizon: result.horizon,
		economicLimitRate: result.economicLimitRate,
		method: result.method,
		basis: result.basis,
		evidenceKind: result.evidenceKind,
		cumulativeProduction: result.cumulativeProduction,
		volumeUnit: result.volumeUnit,
		volumeBasis: result.volumeBasis,
		forecast: result.forecast,
		uncertainty: result.uncertainty,
		reviewStatus: result.reviewStatus,
		professionalAcceptance: false,
		authorizesReserves: false,
	};
	return writeReviewerNote(runtime, {
		signal,
		system:
			"Explain the supplied modeled production for a human reviewer. Never change numbers, fill missing evidence, invent percentiles, certify reserves, approve assumptions or authorize action. This is unreviewed interpretation; unavailable uncertainty remains unavailable.",
		prompt: `Explain this unreviewed finite-interval calculation in one short note. Daily rates and the declared time conversion are distinct.\n${JSON.stringify(summary)}`,
	});
}

export function typeCurveTools(options: CurveSmithOptions = {}) {
	return [
		ServerFactory.createAnalysisTool(
			"generate_type_curve",
			"Fit source-referenced analog daily-rate histories with a declared fixed-b Arps method, or calculate an explicit parameter scenario. Returns finite modeled volume; uncertainty and professional approval remain unavailable.",
			typeCurveInputSchema.safeExtend({ includeInterpretation: z.boolean().default(false) }),
			async (args, context, signal) => {
				const { includeInterpretation, ...input } = args;
				const { modelRuntime } = options;
				if (includeInterpretation && modelRuntime) verifyModelOwner(modelRuntime, context);
				const result = generateTypeCurve(input);
				return {
					...result,
					interpretation: includeInterpretation ? await interpret(result, modelRuntime, signal) : noNoteRequested,
				};
			},
		),
		ServerFactory.createAnalysisTool(
			"calculate_eur",
			"Calculate finite modeled Arps volume from versioned explicit parameters, daily-rate units, declared time basis, horizon and cutoff. This tool name does not certify ultimate recovery or reserves; no implicit gas/oil conversion.",
			forecastInputSchema,
			async (args) => calculateForecast(args),
		),
	];
}
