import { num, type PlannerDatabase } from "./planner-database";

/**
 * A problem that can come back. Its occurrence goes up only when it returns after it was
 * closed, so a notification id stays the same while the problem lasts.
 */
export function openProblem(
	db: PlannerDatabase,
	input: {
		key: string;
		projectId: string;
		kind: string;
		subject: string;
		headSha: string | null;
	},
	now: number,
): { occurrence: number; opened: boolean } {
	const row = db
		.prepare("SELECT occurrence, open FROM problems WHERE key = ?")
		.get(input.key);
	if (!row) {
		db.prepare(
			"INSERT INTO problems (key, project_id, kind, subject, head_sha, occurrence, open, opened_at) VALUES (?, ?, ?, ?, ?, 1, 1, ?)",
		).run(
			input.key,
			input.projectId,
			input.kind,
			input.subject,
			input.headSha,
			now,
		);
		return { occurrence: 1, opened: true };
	}
	const occurrence = num(row.occurrence) ?? 1;
	if (num(row.open) === 1) return { occurrence, opened: false };
	db.prepare(
		"UPDATE problems SET occurrence = ?, open = 1, opened_at = ?, closed_at = NULL WHERE key = ?",
	).run(occurrence + 1, now, input.key);
	return { occurrence: occurrence + 1, opened: true };
}

/** Closes the open problems of this kind in the project that were not seen this round. */
export function closeProblemsNotSeen(
	db: PlannerDatabase,
	projectId: string,
	kind: string,
	seen: ReadonlySet<string>,
	now: number,
): number {
	const open = db
		.prepare(
			"SELECT key FROM problems WHERE project_id = ? AND kind = ? AND open = 1",
		)
		.all(projectId, kind);
	let closed = 0;
	for (const row of open) {
		const key = String(row.key);
		if (seen.has(key)) continue;
		db.prepare("UPDATE problems SET open = 0, closed_at = ? WHERE key = ?").run(
			now,
			key,
		);
		closed += 1;
	}
	return closed;
}
