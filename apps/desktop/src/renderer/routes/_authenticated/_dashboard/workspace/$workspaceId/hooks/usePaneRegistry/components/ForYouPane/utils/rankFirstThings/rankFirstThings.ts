/** Something the user can do now: an action, or a set of questions. */
export interface FirstThingCandidate {
	id: string;
	/** A hard date, `YYYY-MM-DD` or any form `Date.parse` reads. */
	due: string | null;
	/** How many phases wait on it. */
	blocks: number;
	minutes: number | null;
	createdAt: number;
}

function dueTime(due: string | null): number {
	if (!due) return Number.POSITIVE_INFINITY;
	const time = Date.parse(due);
	return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

/**
 * Order of "First this": a hard date first, then what holds back the most
 * phases, then the quickest, then the oldest.
 */
export function rankFirstThings<T extends FirstThingCandidate>(
	candidates: T[],
	limit = 3,
): T[] {
	return [...candidates]
		.sort(
			(a, b) =>
				dueTime(a.due) - dueTime(b.due) ||
				b.blocks - a.blocks ||
				(a.minutes ?? Number.POSITIVE_INFINITY) -
					(b.minutes ?? Number.POSITIVE_INFINITY) ||
				a.createdAt - b.createdAt,
		)
		.slice(0, limit);
}
