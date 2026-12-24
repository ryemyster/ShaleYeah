/**
 * Monthly volumes, as regulators and operators report them, and the daily rates that a decline needs.
 * The reported volumes stay in the history. How they become rates is the engineer's declared choice.
 */
import { z } from "zod";
import { forecastContextSchema } from "./arps.js";
import { deny } from "./production-error.js";

const DAY = 86_400_000;
const label = z.string().min(1).max(2048);
const reference = z.object({ id: z.string().min(1).max(128), revision: z.string().min(1).max(128) }).strict();
const monthSchema = z.string().regex(/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/);

/** `null` means that the report leaves the value open. It is never the same as zero. */
export const productionPeriodSchema = z
	.object({
		month: monthSchema,
		volume: z.number().finite().nonnegative().nullable(),
		daysProduced: z.number().int().min(0).max(31).nullable(),
	})
	.strict();
export type ProductionPeriod = z.infer<typeof productionPeriodSchema>;

export const periodHistorySchema = z
	.object({
		version: z.literal("0.2.0"),
		observationKind: z.literal("period-volume"),
		formation: label,
		product: forecastContextSchema.shape.product,
		rateUnit: forecastContextSchema.shape.rateUnit,
		volumeUnit: z.enum(["bbl", "Mcf"]),
		timeBasis: forecastContextSchema.shape.timeBasis,
		timeConvention: z.literal("calendar-elapsed"),
		sourceGrain: z.literal("well"),
		/** The published files behind the volumes, and the layout that they were read with. */
		derivedFrom: z
			.array(
				z
					.object({
						source: reference.extend({ uri: label, asOf: z.iso.datetime() }).strict(),
						sha256: z.string().regex(/^[a-f0-9]{64}$/),
						layout: reference,
					})
					.strict(),
			)
			.min(1)
			.max(64),
		wells: z
			.array(
				z
					.object({
						wellRef: reference,
						evidenceKind: z.enum(["observed", "synthetic"]),
						periods: z.array(productionPeriodSchema).min(1).max(1200),
						/** Reports that a later one replaced. */
						superseded: z.array(productionPeriodSchema).max(1200),
					})
					.strict(),
			)
			.min(1)
			.max(64),
	})
	.strict();
export type PeriodHistory = z.infer<typeof periodHistorySchema>;

/** The engineer's assumptions about months. There are no defaults. */
export const periodBasisSchema = z
	.object({
		method: z.literal("volume-per-producing-day"),
		position: z.literal("middle-of-month"),
		minimumDaysProduced: z.number().int().min(1).max(31),
		/** Between the first and the last month used. More than this blocks the forecast. */
		maximumExcludedMonths: z.number().int().min(0).max(1200),
	})
	.strict();
type PeriodBasis = z.infer<typeof periodBasisSchema>;

type ExclusionReason =
	"shut_in" | "too_few_producing_days" | "no_volume" | "not_reported" | "days_not_reported" | "volume_not_reported";

const start = (month: string) => Date.parse(`${month}-01T00:00:00Z`);
function next(month: string): string {
	const date = new Date(start(month));
	date.setUTCMonth(date.getUTCMonth() + 1);
	return date.toISOString().slice(0, 7);
}

function exclusion({ volume, daysProduced }: ProductionPeriod, minimum: number): ExclusionReason | null {
	if (daysProduced === null) return volume === null ? "not_reported" : "days_not_reported";
	if (daysProduced === 0) return "shut_in";
	if (volume === null) return "volume_not_reported";
	if (daysProduced < minimum) return "too_few_producing_days";
	return volume === 0 ? "no_volume" : null;
}

type UsedPeriod = ProductionPeriod & { volume: number; daysProduced: number };
const gaveRate =
	(minimum: number) =>
	(period: ProductionPeriod): period is UsedPeriod =>
		exclusion(period, minimum) === null;

/** Contradictions inside a report are errors. They are not a reason to leave a month out. */
function checkPeriods(periods: readonly ProductionPeriod[]): void {
	for (const [index, { month, volume, daysProduced }] of periods.entries()) {
		const days = daysProduced ?? 0;
		const contradicts = daysProduced === 0 && volume !== null && volume > 0;
		const inOrder = index === 0 || month > periods[index - 1].month;
		if (contradicts || !inOrder || days > (start(next(month)) - start(month)) / DAY) deny("period_mismatch");
	}
}

function convertWell(well: PeriodHistory["wells"][number], history: PeriodHistory, basis: PeriodBasis) {
	const { wellRef, evidenceKind, periods } = well;
	checkPeriods(periods);
	const used = periods.filter(gaveRate(basis.minimumDaysProduced));
	const first = used[0] ?? deny("no_production");
	const last = used[used.length - 1];
	const middle = (month: string) => (start(month) + start(next(month))) / 2;
	const origin = middle(first.month);
	const observations = used.map(({ month, volume, daysProduced }) => ({
		elapsedTime: (middle(month) - origin) / DAY / history.timeBasis.daysPerUnit,
		observedAt: new Date(middle(month)).toISOString(),
		rate: volume / daysProduced,
		operation: "producing" as const,
	}));
	const reported = new Map(periods.map((period) => [period.month, period]));
	const excluded: { month: string; reason: ExclusionReason }[] = [];
	const final = periods[periods.length - 1].month;
	for (let month = first.month; month <= final; month = next(month)) {
		const period = reported.get(month);
		const reason = period ? exclusion(period, basis.minimumDaysProduced) : "not_reported";
		if (reason) excluded.push({ month, reason });
	}
	if (excluded.length > basis.maximumExcludedMonths) deny("too_many_excluded_months");
	return {
		well: { wellRef, evidenceKind, origin: new Date(origin).toISOString(), observations },
		summary: { wellRef, firstMonth: first.month, lastMonth: last.month, monthsUsed: used.length, excluded },
	};
}

/** Average daily rates over the producing days, with every month that gave none and why. */
export function ratesFromPeriods(history: PeriodHistory, basis: PeriodBasis) {
	const converted = history.wells.map((well) => convertWell(well, history, basis));
	const { formation, product, rateUnit, timeBasis, timeConvention, sourceGrain } = history;
	return {
		history: {
			...{ formation, product, rateUnit, timeBasis, timeConvention, sourceGrain },
			version: "0.1.0" as const,
			observationKind: "instantaneous-rate" as const,
			wells: converted.map(({ well }) => well),
		},
		periods: converted.map(({ summary }) => summary),
	};
}
