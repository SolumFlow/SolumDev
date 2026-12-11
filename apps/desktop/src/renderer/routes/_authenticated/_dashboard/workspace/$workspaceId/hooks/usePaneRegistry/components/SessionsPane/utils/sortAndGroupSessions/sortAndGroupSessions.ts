import type {
	SessionGrouping,
	SessionSortColumn,
	SortDirection,
} from "../../../../../../types";
import type { SessionRow, WaitingOn } from "../deriveSessionRows";
import { groupSessionsByPlan } from "../groupSessionsByPlan";

export interface SessionSort {
	column: SessionSortColumn;
	direction: SortDirection;
}

export const SESSION_STATUS_ORDER = [
	"you",
	"failed",
	"check",
	"working",
	"idle",
] as const;

export type SessionStatusGroup = (typeof SESSION_STATUS_ORDER)[number];

export type SessionGroup =
	| { kind: "plan"; key: string; plan: string | null; rows: SessionRow[] }
	| { kind: "status"; key: SessionStatusGroup; rows: SessionRow[] }
	| { kind: "all"; key: "all"; rows: SessionRow[] };

const STATUS_OF: Record<WaitingOn["kind"], SessionStatusGroup> = {
	questions: "you",
	you: "you",
	"no-step": "you",
	"stale-check": "you",
	review: "you",
	failed: "failed",
	queued: "check",
	"check-running": "check",
	working: "working",
	continuing: "working",
	idle: "idle",
};

export function sessionStatusGroup(row: SessionRow): SessionStatusGroup {
	return STATUS_OF[row.waitingOn.kind];
}

const CHECK_RANK = { failed: 0, running: 1, queued: 2, passed: 3 } as const;

/** Red first, then running, queued, green; no checks last. */
function checkRank(row: SessionRow): number {
	if (!Array.isArray(row.checks) || row.checks.length === 0) return 4;
	return Math.min(...row.checks.map((check) => CHECK_RANK[check.state]));
}

function compare(
	column: SessionSortColumn,
): (a: SessionRow, b: SessionRow) => number {
	switch (column) {
		case "session":
			return (a, b) =>
				a.name.localeCompare(b.name, undefined, {
					sensitivity: "base",
					numeric: true,
				});
		case "status":
			return (a, b) =>
				SESSION_STATUS_ORDER.indexOf(sessionStatusGroup(a)) -
				SESSION_STATUS_ORDER.indexOf(sessionStatusGroup(b));
		case "checks":
			return (a, b) => checkRank(a) - checkRank(b);
	}
}

export function nextSessionSort(
	current: SessionSort | undefined,
	column: SessionSortColumn,
): SessionSort {
	return current?.column === column
		? { column, direction: current.direction === "asc" ? "desc" : "asc" }
		: { column, direction: "asc" };
}

/** Without a sort the rows keep their order: most urgent first. */
export function sortSessions(
	rows: SessionRow[],
	sort: SessionSort | undefined,
): SessionRow[] {
	if (!sort) return rows;
	const by = compare(sort.column);
	const sign = sort.direction === "asc" ? 1 : -1;
	return rows
		.map((row, index) => ({ row, index }))
		.sort((a, b) => sign * by(a.row, b.row) || a.index - b.index)
		.map(({ row }) => row);
}

/** The voorman stays out of every group; he has his own card. */
export function sortAndGroupSessions(
	rows: SessionRow[],
	sort: SessionSort | undefined,
	grouping: SessionGrouping,
): { voorman: SessionRow | null; groups: SessionGroup[] } {
	const byPlan = groupSessionsByPlan(rows);
	const { voorman } = byPlan;
	if (grouping === "plan") {
		return {
			voorman,
			groups: byPlan.groups.map((group) => ({
				kind: "plan",
				...group,
				rows: sortSessions(group.rows, sort),
			})),
		};
	}
	const sorted = sortSessions(
		rows.filter((row) => row !== voorman),
		sort,
	);
	if (grouping === "none") {
		return {
			voorman,
			groups:
				sorted.length > 0 ? [{ kind: "all", key: "all", rows: sorted }] : [],
		};
	}
	return {
		voorman,
		groups: SESSION_STATUS_ORDER.map(
			(key): SessionGroup => ({
				kind: "status",
				key,
				rows: sorted.filter((row) => sessionStatusGroup(row) === key),
			}),
		).filter((group) => group.rows.length > 0),
	};
}
