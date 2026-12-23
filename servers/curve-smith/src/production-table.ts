/**
 * How a publisher's table maps to monthly volumes of one well. A layout is reviewed settings, so another
 * state, province or operator needs a new layout and a sample of its files, not new code.
 */
import { z } from "zod";
import { type ProductionPeriod, productionPeriodSchema } from "./period-history.js";
import { deny } from "./production-error.js";

const column = z.string().min(1).max(128);
const layoutSchema = z
	.object({
		id: z.string().min(1).max(128),
		revision: z.string().min(1).max(128),
		publisher: z.string().min(1).max(512),
		/** What one row counts. Only a completion can become a well's history. */
		grain: z.enum(["well-completion", "lease"]),
		key: z.array(column).min(1).max(8),
		month: z.union([
			z.object({ year: column, month: column }).strict(),
			/** One column such as `202401`. */
			z.object({ yearMonth: column }).strict(),
		]),
		daysProduced: column,
		volumes: z
			.object({
				oil: z.object({ column, unit: z.literal("bbl") }).strict(),
				gas: z.object({ column, unit: z.literal("Mcf") }).strict(),
			})
			.strict(),
		/** When the publisher accepted a report. Without it, two different reports of a month are refused. */
		acceptedOn: column.nullable(),
		notReported: z.array(z.string().max(32)).max(8),
	})
	.strict();
export type ProductionLayout = z.infer<typeof layoutSchema>;
export const parseLayout = (value: unknown): ProductionLayout => layoutSchema.parse(value);

type Row = Readonly<Record<string, string>>;
export interface WellSelection {
	wellRef: { id: string; revision: string };
	/** The well as the publisher names it, for every key column of the layout. */
	key: Readonly<Record<string, string>>;
}
interface Report {
	period: ProductionPeriod;
	acceptedOn: string;
}

/** Year, month, day and time in an order that sorts. */
function sortableDate(text: string): string {
	const local = /^(\d{2})\/(\d{2})\/(\d{4})(?: (\d{2}:\d{2}:\d{2}))?$/.exec(text);
	if (local) return `${local[3]}-${local[1]}-${local[2]} ${local[4] ?? "00:00:00"}`;
	const iso = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}:\d{2})(?:\.\d+)?)?$/.exec(text);
	return iso ? `${iso[1]} ${iso[2] ?? "00:00:00"}` : deny("layout_mismatch");
}

/** Collects the chosen wells from any number of files that have this layout. */
export function collectProduction(layout: ProductionLayout, product: "oil" | "gas", wells: readonly WellSelection[]) {
	if (layout.grain !== "well-completion") deny("unsupported_capability");
	const identity = (row: Row) => JSON.stringify(layout.key.map((name) => row[name]));
	const found = new Map<string, Map<string, Report>>();
	const replaced = new Map<string, ProductionPeriod[]>();
	for (const { key } of wells) {
		const complete = Object.keys(key).length === layout.key.length && layout.key.every((name) => key[name]);
		if (!complete || found.has(identity(key))) deny("well_key_mismatch");
		found.set(identity(key), new Map());
		replaced.set(identity(key), []);
	}
	const text = (row: Row, name: string) => row[name] ?? deny("layout_mismatch");
	const amount = (row: Row, name: string) => {
		const value = text(row, name);
		if (layout.notReported.includes(value)) return null;
		return /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : deny("layout_mismatch");
	};
	const monthOf = (row: Row) => {
		if ("yearMonth" in layout.month) return text(row, layout.month.yearMonth).replace(/^(\d{4})(\d{2})$/, "$1-$2");
		return `${text(row, layout.month.year)}-${text(row, layout.month.month).padStart(2, "0")}`;
	};
	const read = (row: Row): Report => {
		const period = productionPeriodSchema.safeParse({
			month: monthOf(row),
			volume: amount(row, layout.volumes[product].column),
			daysProduced: amount(row, layout.daysProduced),
		});
		if (!period.success) return deny("layout_mismatch");
		return { period: period.data, acceptedOn: layout.acceptedOn ? sortableDate(text(row, layout.acceptedOn)) : "" };
	};

	return {
		take(row: Row): void {
			for (const name of layout.key) text(row, name);
			const id = identity(row);
			const reports = found.get(id);
			if (!reports) return;
			const report = read(row);
			const known = reports.get(report.period.month);
			if (!known) {
				reports.set(report.period.month, report);
				return;
			}
			const { volume, daysProduced } = known.period;
			if (volume === report.period.volume && daysProduced === report.period.daysProduced) return;
			// The same month with other values: only a later report can replace an earlier one.
			if (known.acceptedOn === report.acceptedOn) deny("conflicting_periods");
			const [earlier, later] = known.acceptedOn < report.acceptedOn ? [known, report] : [report, known];
			reports.set(report.period.month, later);
			replaced.get(id)?.push(earlier.period);
		},
		finish() {
			const byMonth = (a: ProductionPeriod, b: ProductionPeriod) => a.month.localeCompare(b.month);
			return wells.map(({ wellRef, key }) => {
				const periods = [...(found.get(identity(key))?.values() ?? [])].map(({ period }) => period).sort(byMonth);
				if (!periods.length) deny("well_not_found");
				return { wellRef, periods, superseded: (replaced.get(identity(key)) ?? []).sort(byMonth) };
			});
		},
	};
}
