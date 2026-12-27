/** Calendar dates beside the day numbers of a schedule. A model that had only the number worked out a wrong date. */

const DAY = 86_400_000;
/** Shown with the dates, because a finish at the start of a day can also be read as the end of the day before. */
export const DATE_MEANING =
	"Day 0 is the start of the anchor date, at midnight UTC. A date is the day in which the moment falls: a finish after a whole number of days is at the start of its date.";

interface Calendar {
	anchorDate: string;
	unit: string | null;
}
interface Moments {
	startDayExact?: string | null;
	finishDayExact?: string | null;
}

/** The date of an exact day, such as `7/2`. Unknown for other units, and for a day that no calendar has. */
export function dateOfDay(day: string | null, { anchorDate, unit }: Calendar): string | null {
	if (day === null || unit !== "elapsed-day") return null;
	const [numerator, denominator] = day.split("/").map(BigInt);
	const date = new Date(Date.parse(`${anchorDate}T00:00:00Z`) + Number(numerator / denominator) * DAY);
	return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

/** The same row, with a date for each day that it has. */
export const withDates = <Row extends Moments>(row: Row, calendar: Calendar) => ({
	...row,
	...(row.startDayExact === undefined ? {} : { startDate: dateOfDay(row.startDayExact, calendar) }),
	finishDate: dateOfDay(row.finishDayExact ?? null, calendar),
});
