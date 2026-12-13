/** Which new work a band of weekly usage allows. Running sessions always finish their step. */
export type AllowedWork =
	| "normal"
	| "repair-and-small"
	| "repair-only"
	| "none";

export interface WeeklyUsageTable {
	/** Four rising percentages; below the first `mostBelow[0]`, from the last none. */
	limits: [number, number, number, number];
	mostBelow: [number, number, number, number];
	unknownMost: number;
	staleAfterMs: number;
}

/**
 * The voorman's current setting `VOORMAN_WEEK_GRENZEN=98,99,100`. Three numbers are the upper
 * three limits and 60 stays the first, as `weekgebruik.mjs` reads them.
 */
export const DEFAULT_WEEKLY_USAGE_TABLE: WeeklyUsageTable = {
	limits: [60, 98, 99, 100],
	mostBelow: [5, 3, 2, 1],
	unknownMost: 2,
	staleAfterMs: 30 * 60_000,
};

/** The platform rules of the assignment, kept as a regression case. */
export const ASSIGNMENT_WEEKLY_USAGE_TABLE: WeeklyUsageTable = {
	limits: [60, 80, 90, 95],
	mostBelow: [5, 3, 2, 1],
	unknownMost: 2,
	staleAfterMs: 30 * 60_000,
};

const ALLOWED_BELOW: AllowedWork[] = [
	"normal",
	"normal",
	"repair-and-small",
	"repair-only",
];

/** Reads a setting like the voorman's: four numbers, or three that are the upper three. */
export function weeklyLimitsFrom(
	setting: string,
): WeeklyUsageTable["limits"] | null {
	const numbers = setting
		.split(",")
		.map((part) => Number(part.trim()))
		.filter((n) => Number.isFinite(n) && n > 0);
	const limits: number[] | null =
		numbers.length === 4
			? numbers
			: numbers.length === 3
				? [Math.min(60, numbers[0] ?? 60), ...numbers]
				: null;
	if (!limits) return null;
	const rising = limits.every((n, i) => i === 0 || n >= (limits[i - 1] ?? 0));
	return rising ? (limits as WeeklyUsageTable["limits"]) : null;
}

export interface WeeklyUsage {
	percent: number | null;
	fetchedAt: number | null;
	account: string | null;
}

export interface CapacityVerdict {
	most: number;
	allowed: AllowedWork;
	percent: number | null;
	measuredAt: number | null;
	unknown: boolean;
	band: number;
}

export function capacityFromWeeklyUsage(
	usage: WeeklyUsage | null,
	table: WeeklyUsageTable,
	now: number,
): CapacityVerdict {
	const fresh =
		usage !== null &&
		usage.percent !== null &&
		Number.isFinite(usage.percent) &&
		usage.fetchedAt !== null &&
		usage.fetchedAt <= now &&
		now - usage.fetchedAt < table.staleAfterMs;
	if (!fresh) {
		return {
			most: table.unknownMost,
			allowed: "normal",
			percent: usage?.percent ?? null,
			measuredAt: usage?.fetchedAt ?? null,
			unknown: true,
			band: -1,
		};
	}
	const percent = usage.percent as number;
	const band = table.limits.findIndex((limit) => percent < limit);
	if (band === -1) {
		return {
			most: 0,
			allowed: "none",
			percent,
			measuredAt: usage.fetchedAt,
			unknown: false,
			band: 4,
		};
	}
	return {
		most: table.mostBelow[band] ?? 0,
		allowed: ALLOWED_BELOW[band] ?? "none",
		percent,
		measuredAt: usage.fetchedAt,
		unknown: false,
		band,
	};
}
