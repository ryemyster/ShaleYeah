/** Three scenarios of one well over ten years, for a rehearsal (`scripts/rehearse.mts`). All of it is made up, and the files agree with
 * each other: net cash flow = sales - royalty - tax - operating cost - capital. */
const INTEREST = { working: 0.75, revenue: 0.6 };
const TAX = 0.07;
const VOLUMES = [0, 52000, 31000, 22500, 17800, 14700, 12500, 10900, 9600, 8600, 7700];
const START = 3_400_000;

/** A low price pays the money back in year seven, and still has a negative NPV. The workover in year six changes the sign of the
 * cash flow again, so that no single IRR exists. */
const CASES: { id: string; price: number; capital: Record<number, number> }[] = [
	{ id: "base", price: 68, capital: { 0: START } },
	{ id: "low-price", price: 55, capital: { 0: START } },
	{ id: "workover", price: 68, capital: { 0: START, 6: 900_000 } },
];
const MARKET = [71.2, 69.8, 67.9, 63.4, 61.7, 66.1, 67.3, 64.2, 63.8, 60.9, 59.6];

const years = CASES.flatMap(({ id, price, capital }) =>
	VOLUMES.map((volume, period) => {
		const sales = volume * price * INTEREST.working;
		const royalty = Math.round(volume * price * (INTEREST.working - INTEREST.revenue));
		const tax = Math.round((sales - royalty) * TAX);
		const operating = period ? Math.round(INTEREST.working * (260_000 + 5000 * (period - 1))) : 0;
		const invested = capital[period] ?? 0;
		return {
			id,
			period,
			volume,
			price,
			royalty,
			tax,
			operating,
			invested,
			net: sales - royalty - tax - operating - invested,
		};
	}),
);
const table = (header: string, rows: (string | number)[][]) =>
	`${[header, ...rows.map((row) => row.join(","))].join("\n")}\n`;

export const scenarioIds = CASES.map(({ id }) => id);
export const interest = INTEREST;
export const tenYears: Record<string, string> = {
	"cash-flows": table(
		"scenarioId,scenarioRevision,period,netCashFlow",
		years.map(({ id, period, net }) => [id, "r1", period, net]),
	),
	assumptions: table("category,statement", [
		["basis", "Net to our interest in nominal dollars"],
		["price", "One flat price for all years in each scenario"],
		["workover", "Pump replacement and cleanout in year 6"],
	]),
	forecast: table(
		"scenarioId,period,oilVolume,unit",
		years.filter(({ period }) => period).map(({ id, period, volume }) => [id, period, volume, "bbl"]),
	),
	prices: table(
		"scenarioId,period,price,currency,unit",
		years.filter(({ period }) => period).map(({ id, period, price }) => [id, period, price, "USD", "bbl"]),
	),
	costs: table(
		"scenarioId,period,netOperatingExpense,netCapital,currency",
		years.map(({ id, period, operating, invested }) => [id, period, operating, invested, "USD"]),
	),
	ownership: table(
		"scenarioId,workingInterest,revenueInterest",
		CASES.map(({ id }) => [id, INTEREST.working, INTEREST.revenue]),
	),
	fiscal: table(
		"scenarioId,period,netTax,netRoyalty,currency",
		years.map(({ id, period, tax, royalty }) => [id, period, tax, royalty, "USD"]),
	),
	"market-prices": table(
		"period,series,price,currency,unit,frequency",
		MARKET.map((price, month) => [
			`2025-${String(month + 1).padStart(2, "0")}`,
			"RWTC",
			price,
			"USD",
			"bbl",
			"monthly",
		]),
	),
};
