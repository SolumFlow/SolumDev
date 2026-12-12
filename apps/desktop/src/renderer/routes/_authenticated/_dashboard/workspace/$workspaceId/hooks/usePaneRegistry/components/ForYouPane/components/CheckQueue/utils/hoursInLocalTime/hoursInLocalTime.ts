/** How far `timeZone` is ahead of UTC at `at`, in ms. */
function zoneOffset(at: number, timeZone: string): number {
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat("en-US", {
			timeZone,
			hourCycle: "h23",
			year: "numeric",
			month: "numeric",
			day: "numeric",
			hour: "numeric",
			minute: "numeric",
			second: "numeric",
		})
			.formatToParts(at)
			.map((part) => [part.type, Number(part.value)]),
	) as Record<string, number>;
	const asUtc = Date.UTC(
		parts.year ?? 0,
		(parts.month ?? 1) - 1,
		parts.day ?? 1,
		parts.hour ?? 0,
		parts.minute ?? 0,
		parts.second ?? 0,
	);
	return asUtc - Math.floor(at / 1000) * 1000;
}

/**
 * The moment of a wall-clock time like "23:00" in `timeZone`, on the day it
 * is there at `now`. Null when the zone or the time cannot be read.
 */
export function wallClockToday(
	clock: string,
	timeZone: string,
	now: number,
): number | null {
	const match = /^(\d{1,2}):(\d{2})$/.exec(clock);
	if (!match) return null;
	try {
		const offset = zoneOffset(now, timeZone);
		const local = new Date(now + offset);
		return (
			Date.UTC(
				local.getUTCFullYear(),
				local.getUTCMonth(),
				local.getUTCDate(),
				Number(match[1]),
				Number(match[2]),
			) - offset
		);
	} catch {
		return null;
	}
}
