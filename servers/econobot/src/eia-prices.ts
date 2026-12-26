/** Which spot prices of EIA the Economist keeps, and the table that they become. */
import { collectEiaSeries, eiaSeriesName } from "@shaleyeah/sdk";
import { z } from "zod";

export const priceSelectionSchema = z
	.object({
		kind: z.literal("eia-prices"),
		series: z.array(eiaSeriesName).min(1).max(16),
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

/** Collects the chosen series from one or more answers. */
export function collectPrices({ reportedUnit, currency, unit, ...selection }: PriceSelection) {
	const { frequency, maxObservationAgeDays } = selection;
	const series = selection.series.map((name) => ({ name, reportedUnit }));
	const prices = collectEiaSeries({ series, frequency, maxObservationAgeDays });
	return {
		read: prices.read,
		/** A table with the values as EIA wrote them, each series in the order of time. */
		table(now: Date): string {
			const lines = [...prices.finish(now)].flatMap(([name, observations]) =>
				observations.map(({ period, value }) => [period, name, value, currency, unit, frequency].join(",")),
			);
			return `${["period,series,price,currency,unit,frequency", ...lines].join("\n")}\n`;
		},
	};
}
