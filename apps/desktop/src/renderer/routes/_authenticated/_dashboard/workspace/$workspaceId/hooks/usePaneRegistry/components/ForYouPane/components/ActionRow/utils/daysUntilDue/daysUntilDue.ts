const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})/;

function localDay(time: Date): number {
	return Date.UTC(time.getFullYear(), time.getMonth(), time.getDate());
}

/** Whole calendar days from now to a due date; negative when it is late, null for no readable date. */
export function daysUntilDue(
	due: string | null | undefined,
	now: number,
): number | null {
	const parts = due ? DATE_ONLY.exec(due) : null;
	if (!parts) return null;
	const day = Date.UTC(
		Number(parts[1]),
		Number(parts[2]) - 1,
		Number(parts[3]),
	);
	return Math.round((day - localDay(new Date(now))) / DAY_MS);
}
