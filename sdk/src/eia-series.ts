/** Reads what the EIA API (version 2) answers for its price and gas series, without changing a value. */
import { z } from "zod";
import { DECIMAL } from "./published-table.js";
import { stopImport } from "./source-import.js";

const DAY_MS = 86_400_000;
/** EIA's own name of a series, for example RWTC for WTI at Cushing. */
export const eiaSeriesName = z.string().regex(/^[A-Z][A-Z0-9_]{0,31}$/);

const responseSchema = z.object({
	response: z.object({
		total: z.coerce.number().int().min(1),
		frequency: z.string(),
		data: z
			.array(z.object({ period: z.string(), series: z.string(), units: z.string(), value: z.unknown() }))
			.min(1)
			.max(5000),
	}),
});
type Row = z.infer<typeof responseSchema>["response"]["data"][number];

const PERIODS = {
	daily: { pattern: /^\d{4}-\d{2}-\d{2}$/, first: "", months: 0 },
	monthly: { pattern: /^\d{4}-\d{2}$/, first: "-01", months: 1 },
	annual: { pattern: /^\d{4}$/, first: "-01-01", months: 12 },
} as const;
export type EiaFrequency = keyof typeof PERIODS;

/** The moment after a period: midnight UTC of the next day, month or year. */
function periodEnd(period: string, frequency: EiaFrequency): number {
	const { pattern, first, months } = PERIODS[frequency];
	if (!pattern.test(period) || !z.iso.date().safeParse(period + first).success) stopImport("invalid_prices");
	const start = new Date(`${period}${first}T00:00:00Z`);
	if (!months) return start.getTime() + DAY_MS;
	return start.setUTCMonth(start.getUTCMonth() + months);
}

interface EiaSelection {
	/** EIA's name of each series, and its unit exactly as EIA writes it. */
	series: readonly { name: string; reportedUnit: string }[];
	frequency: EiaFrequency;
	/** How long ago the newest value of each series may have ended. */
	maxObservationAgeDays: number;
}
interface Observation {
	period: string;
	/** The digits that EIA wrote. */
	value: string;
	end: number;
}

/** Collects the chosen series from one or more answers. */
export function collectEiaSeries({ series, frequency, maxObservationAgeDays }: EiaSelection) {
	const found = new Map(
		series.map(({ name, reportedUnit }) => [name, { reportedUnit, observations: new Map<string, Observation>() }]),
	);
	if (found.size !== series.length) stopImport("configuration");

	function take(row: Row, asOf: number): void {
		const { reportedUnit, observations } = found.get(row.series) ?? stopImport("unknown_series");
		if (row.units !== reportedUnit) stopImport("unit_mismatch");
		// A gap stays a gap for the operator to look at. A price below zero is real: WTI on 20 April 2020.
		if (typeof row.value !== "string" || !DECIMAL.test(row.value)) stopImport("price_not_reported");
		const end = periodEnd(row.period, frequency);
		if (end > asOf) stopImport("period_not_ended");
		if (observations.has(row.period)) stopImport("duplicate_period");
		observations.set(row.period, { period: row.period, value: row.value, end });
	}
	function ordered(observations: Map<string, Observation>, now: Date): Observation[] {
		const inOrder = [...observations.values()].sort((a, b) => a.end - b.end);
		const newest = inOrder.at(-1) ?? stopImport("series_missing");
		if (now.getTime() - newest.end > maxObservationAgeDays * DAY_MS) stopImport("stale_prices");
		// Trading days have holidays. Months and years do not.
		const next = ({ end, period }: Observation) => new Date(end).toISOString().slice(0, period.length);
		if (frequency !== "daily" && inOrder.some(({ period }, i) => i && next(inOrder[i - 1]) !== period))
			stopImport("period_missing");
		return inOrder;
	}

	return {
		read(bytes: Uint8Array, asOf: string): void {
			const parsed = responseSchema.safeParse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
			const { total, frequency: reported, data } = parsed.data?.response ?? stopImport("invalid_prices");
			if (reported !== frequency) stopImport("frequency_mismatch");
			// EIA sends at most 5,000 rows, and says how many there are.
			if (total !== data.length) stopImport("incomplete_response");
			for (const row of data) take(row, Date.parse(asOf));
		},
		/** The values of each series in the order of time. */
		finish: (now: Date) =>
			new Map([...found].map(([name, { observations }]) => [name, ordered(observations, now)] as const)),
	};
}
