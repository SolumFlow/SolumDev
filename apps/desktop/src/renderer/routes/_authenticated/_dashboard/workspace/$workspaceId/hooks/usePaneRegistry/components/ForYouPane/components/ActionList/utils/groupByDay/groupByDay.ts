export type DayGroup = "today" | "yesterday" | "this-week" | "older";

const DAYS_TO_MONDAY = [6, 0, 1, 2, 3, 4, 5];

function startOfDay(now: number, daysBack: number): number {
	const day = new Date(now);
	day.setHours(0, 0, 0, 0);
	day.setDate(day.getDate() - daysBack);
	return day.getTime();
}

/** Splits a list that is newest first by the day each thing came in. Weeks start on Monday. */
export function groupByDay<T>(
	items: ReadonlyArray<T>,
	timeOf: (item: T) => number,
	now: number,
): { day: DayGroup; items: T[] }[] {
	const today = startOfDay(now, 0);
	const yesterday = startOfDay(now, 1);
	const monday = startOfDay(now, DAYS_TO_MONDAY[new Date(now).getDay()] ?? 0);
	const groups: { day: DayGroup; items: T[] }[] = [];
	for (const item of items) {
		const at = timeOf(item);
		const day =
			at >= today
				? "today"
				: at >= yesterday
					? "yesterday"
					: at >= monday
						? "this-week"
						: "older";
		const last = groups.at(-1);
		if (last?.day === day) last.items.push(item);
		else groups.push({ day, items: [item] });
	}
	return groups;
}
