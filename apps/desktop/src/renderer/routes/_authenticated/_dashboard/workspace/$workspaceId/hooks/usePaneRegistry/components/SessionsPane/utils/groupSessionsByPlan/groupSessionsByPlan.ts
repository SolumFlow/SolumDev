import type { SessionRow } from "../deriveSessionRows";

export interface SessionPlanGroup {
	key: string;
	/** Null for sessions that did not report a plan. */
	plan: string | null;
	rows: SessionRow[];
}

function reported(row: SessionRow) {
	return row.activity && !row.activity.unreadable ? row.activity : null;
}

/**
 * Takes the rows most urgent first. Sessions of one plan go together in phase
 * order; the group with the most urgent session comes first. The voorman is
 * not part of a group.
 */
export function groupSessionsByPlan(rows: SessionRow[]): {
	voorman: SessionRow | null;
	groups: SessionPlanGroup[];
} {
	const voorman = rows.find((row) => reported(row)?.isVoorman) ?? null;
	const groups = new Map<string, SessionPlanGroup>();
	rows.forEach((row) => {
		if (row === voorman) return;
		const plan = reported(row)?.plan?.trim() || null;
		const key = plan === null ? "" : plan.toLocaleLowerCase();
		const group = groups.get(key) ?? { key, plan, rows: [] };
		group.rows.push(row);
		groups.set(key, group);
	});
	const urgency = new Map(rows.map((row, index) => [row, index]));
	const phaseOf = (row: SessionRow) =>
		reported(row)?.phase?.current ?? Number.POSITIVE_INFINITY;
	for (const group of groups.values()) {
		group.rows.sort(
			(a, b) =>
				phaseOf(a) - phaseOf(b) ||
				(urgency.get(a) ?? 0) - (urgency.get(b) ?? 0),
		);
	}
	const firstUrgency = (group: SessionPlanGroup) =>
		Math.min(...group.rows.map((row) => urgency.get(row) ?? 0));
	return {
		voorman,
		groups: [...groups.values()].sort(
			(a, b) =>
				Number(a.plan === null) - Number(b.plan === null) ||
				firstUrgency(a) - firstUrgency(b),
		),
	};
}
