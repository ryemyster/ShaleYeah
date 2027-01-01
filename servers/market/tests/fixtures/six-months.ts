/** Six months of oil prices, for a rehearsal (`scripts/rehearse.mts`). All of it is made up. The regional average lacks one month on
 * purpose. */
const MONTHS = ["2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"];
const prices = (id: string, location: string, basis: string, sourceUri: string, values: (number | null)[]) => ({
	id,
	commodity: "oil",
	location,
	basis,
	unit: "USD/bbl",
	frequency: "monthly",
	retrievedAt: "2026-11-19T06:00:00.000Z",
	vintage: "2026-11-18T22:00:00.000Z",
	sourceUri,
	heatContent: null,
	observations: MONTHS.flatMap((period, index) => {
		const value = values[index];
		return value === null ? [] : [{ period, value }];
	}),
});
const scenario = (id: string, benchmarkPrice: number, basisDifferential: number, rationale: string) => ({
	id,
	period: "2027-01",
	commodity: "oil",
	region: "DJ Basin",
	unit: "USD/bbl",
	benchmarkPrice,
	basisDifferential,
	rationale,
});

export const sixMonths = {
	mandate: {
		version: "0.1.0",
		commodity: "oil",
		region: "DJ Basin",
		asOf: "2026-11-20T12:00:00.000Z",
		frequency: "monthly",
		requiredPeriods: MONTHS,
		benchmarkSeriesId: "wti-cushing",
		realizedSeriesId: "mesa-dj-basin",
		regionalSeriesId: "state-first-purchase",
		targetUnit: "USD/bbl",
		maxObservationAgeSeconds: 20_736_000,
		maxConversionAgeSeconds: 604_800,
		requiredScenarioIds: ["base", "downside", "upside"],
	},
	series: {
		version: "0.1.0",
		series: [
			prices(
				"wti-cushing",
				"Cushing",
				"spot-benchmark",
				"urn:operator:wti-table",
				[64.2, 66.1, 67.4, 65.3, 63.8, 61.9],
			),
			prices(
				"mesa-dj-basin",
				"DJ Basin",
				"realized",
				"urn:operator:sales-statements",
				[58.9, 60.7, 61.5, 59.2, 58.1, 55.4],
			),
			prices("state-first-purchase", "DJ Basin", "regional-average", "urn:operator:state-table", [
				60.1,
				62,
				63.1,
				61.2,
				null,
				57.6,
			]),
		],
	},
	assumptions: {
		version: "0.1.0",
		asOf: "2026-11-19T00:00:00.000Z",
		scenarios: [
			scenario("base", 62, -5.5, "Close to the last three months"),
			scenario("downside", 52, -7, "More supply than demand, and full pipelines"),
			scenario("upside", 74, -4.5, "Less supply, and a new pipeline"),
		],
	},
};
