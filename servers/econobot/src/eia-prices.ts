/** Reads what the EIA API (version 2) answers for spot prices, without changing a value. */
import { DECIMAL, stopImport } from "@shaleyeah/sdk";
import { z } from "zod";

const DAY_MS = 86_400_000;
const seriesId = z.string().regex(/^[A-Z][A-Z0-9_]{0,31}$/);
export const priceSelectionSchema = z
	.object({
		kind: z.literal("eia-prices"),
		/** EIA's own names, for example RWTC for WTI at Cushing. */
		series: z.array(seriesId).min(1).max(16),
		frequency: z.enum(["daily", "monthly", "annual"]),
		/** The unit as EIA writes it, and what it means here. All series of one file share it. */
		reportedUnit: z.string().min(1).max(32),
		currency: z.string().regex(/^[A-Z]{3}$/),
		unit: z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,15}$/),
		/** How long ago the newest price of each series may have ended. */
		maxObservationAgeDays: z.number().int().min(1).max(36500),
	})
	.strict();
export type PriceSelection = z.infer<typeof priceSelectionSchema>;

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

/** The moment after a period: midnight UTC of the next day, month or year. */
function periodEnd(period: string, frequency: PriceSelection["frequency"]): number {
	const { pattern, first, months } = PERIODS[frequency];
	if (!pattern.test(period) || !z.iso.date().safeParse(period + first).success) stopImport("invalid_prices");
	const start = new Date(`${period}${first}T00:00:00Z`);
	if (!months) return start.getTime() + DAY_MS;
	return start.setUTCMonth(start.getUTCMonth() + months);
}

interface Price {
	period: string;
	value: string;
	end: number;
}

/** Collects the chosen series from one or more answers. */
export function collectPrices(selection: PriceSelection) {
	const { frequency, reportedUnit, series } = selection;
	const found = new Map(series.map((id) => [id, new Map<string, Price>()]));
	if (found.size !== series.length) stopImport("configuration");

	function take(row: Row, asOf: number): void {
		const prices = found.get(row.series) ?? stopImport("unknown_series");
		if (row.units !== reportedUnit) stopImport("unit_mismatch");
		// A gap stays a gap for the operator to look at. A price below zero is real: WTI on 20 April 2020.
		if (typeof row.value !== "string" || !DECIMAL.test(row.value)) stopImport("price_not_reported");
		const end = periodEnd(row.period, frequency);
		if (end > asOf) stopImport("period_not_ended");
		if (prices.has(row.period)) stopImport("duplicate_period");
		prices.set(row.period, { period: row.period, value: row.value, end });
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
		/** A table with the values as EIA wrote them, each series in the order of time. */
		table(now: Date): string {
			const lines = ["period,series,price,currency,unit,frequency"];
			for (const [id, prices] of found) {
				const ordered = [...prices.values()].sort((a, b) => a.end - b.end);
				const newest = ordered.at(-1) ?? stopImport("series_missing");
				if (now.getTime() - newest.end > selection.maxObservationAgeDays * DAY_MS) stopImport("stale_prices");
				// Trading days have holidays. Months and years do not.
				const next = (price: Price) => new Date(price.end).toISOString().slice(0, price.period.length);
				if (frequency !== "daily" && ordered.some((price, i) => i && next(ordered[i - 1]) !== price.period))
					stopImport("period_missing");
				for (const { period, value } of ordered)
					lines.push([period, id, value, selection.currency, selection.unit, frequency].join(","));
			}
			return `${lines.join("\n")}\n`;
		},
	};
}
