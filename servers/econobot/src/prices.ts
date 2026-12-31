/** Declared and published prices, for reading. No calculation uses them: the operator's cash flows already hold the declared ones. */
import { parse } from "csv-parse/sync";

const DECK = "scenarioId,period,price,currency,unit";
/** What the import of published prices writes (`eia-prices.ts`). */
const PUBLISHED = "period,series,price,currency,unit,frequency";
// The connector has read the file with the same limit before.
const MAX_RECORD_SIZE = 1048576;
const isWhole = (value: string) => /^\d+$/.test(value);
const isPrice = (value: string) => /^-?\d+(\.\d+)?$/.test(value);

interface Price {
	period: number;
	price: number;
}
const rangeOf = (prices: { price: number }[]) =>
	prices.reduce(([low, high], { price }) => [Math.min(low, price), Math.max(high, price)], [Infinity, -Infinity]);

/** Adds a value to the list of its name. A daily series has thousands of them. */
function add<Value>(lists: Map<string, Value[]>, name: string, value: Value) {
	const list = lists.get(name);
	if (list) list.push(value);
	else lists.set(name, [value]);
}

/** The rows of a table with exactly these columns. Another table gives none. */
function rowsWith(columns: string, text: string): string[][] {
	const rows: string[][] = parse(text, { bom: true, skip_empty_lines: true, max_record_size: MAX_RECORD_SIZE });
	return rows.shift()?.join() === columns ? rows : [];
}

function describe(prices: Price[], unit: string, periodUnit: string) {
	const first = prices[0];
	const last = prices.at(-1)!;
	const [lowest, highest] = rangeOf(prices);
	const start = `${first.price} ${unit}`;
	if (prices.length === 1) return `${start} in ${periodUnit} ${first.period}`;
	if (lowest === highest) return `${start} from ${periodUnit} ${first.period} to ${periodUnit} ${last.period}`;
	return `${start} in ${periodUnit} ${first.period} and ${last.price} in ${periodUnit} ${last.period}, always between ${lowest} and ${highest}`;
}

/** Reads each deck once, however many scenarios use it. The columns of a deck are the operator's choice, so a deck with others gives
 * nothing, and blocks nothing. */
export function priceReader() {
	const decks = new Map<string, string[][]>();
	const rowsOf = (text: string) => {
		const read = decks.get(text) ?? rowsWith(DECK, text);
		decks.set(text, read);
		return read;
	};
	return (text: string, scenarioId: string, periodUnit: string): string | null => {
		const byUnit = new Map<string, Price[]>();
		for (const [id, period, price, currency, unit] of rowsOf(text)) {
			if (id !== scenarioId) continue;
			if (!isWhole(period) || !isPrice(price)) return null;
			add(byUnit, `${currency} per ${unit}`, { period: Number(period), price: Number(price) });
		}
		const described = [...byUnit].map(([unit, prices]) => {
			const sorted = prices.sort((a, b) => a.period - b.period);
			// "From year 1 to year 10" would hide a year without a price, or with two.
			const isWithoutGap = sorted.every(({ period }, index) => period === sorted[0].period + index);
			return isWithoutGap ? describe(sorted, unit, periodUnit) : null;
		});
		return described.length && !described.includes(null) ? described.join("; ") : null;
	};
}

/** The latest price of each published series, and its range. A table with other columns gives nothing. */
export function publishedPrices(text: string): string[] {
	const bySeries = new Map<string, { period: string; price: number }[]>();
	for (const [period, series, price, currency, unit, frequency] of rowsWith(PUBLISHED, text)) {
		if (!isPrice(price)) return [];
		add(bySeries, [`${series}, ${frequency}`, `${currency} per ${unit}`].join("\n"), { period, price: Number(price) });
	}
	return [...bySeries].map(([name, prices]) => {
		const [series, unit] = name.split("\n");
		const sorted = prices.sort((a, b) => a.period.localeCompare(b.period));
		const latest = sorted.at(-1)!;
		const [lowest, highest] = rangeOf(sorted);
		const range = sorted.length > 1 ? `, the latest. Between ${lowest} and ${highest} since ${sorted[0].period}` : "";
		return `${series}: ${latest.price} ${unit} in ${latest.period}${range}`;
	});
}
