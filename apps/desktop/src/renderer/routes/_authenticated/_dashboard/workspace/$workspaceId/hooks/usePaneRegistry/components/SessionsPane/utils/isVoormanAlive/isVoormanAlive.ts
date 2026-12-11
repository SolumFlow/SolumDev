import type { SessionRow } from "../deriveSessionRows";

/** The voorman sleeps between wake-ups; an hour without word means he stopped. */
export const VOORMAN_QUIET_AFTER_MS = 60 * 60_000;

export function isVoormanAlive(row: SessionRow, now: number): boolean {
	if (row.agentStatus === "working" || row.agentStatus === "permission") {
		return true;
	}
	const reportedAt =
		row.activity && !row.activity.unreadable
			? Date.parse(row.activity.updatedAt)
			: Number.NaN;
	return !Number.isNaN(reportedAt) && now - reportedAt < VOORMAN_QUIET_AFTER_MS;
}
