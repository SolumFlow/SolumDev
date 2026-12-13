import type { PlannerDatabase } from "./planner-database";

export interface Draft {
	id: number;
	assignmentId: string | null;
	projectId: string;
	kind: string;
	body: string;
	reason: string;
	createdAt: number;
}

/** A message or assignment whose recipient is gone stays here with the reason, never in a new terminal. */
export function saveDraft(
	db: PlannerDatabase,
	draft: Omit<Draft, "id" | "createdAt">,
	now: number,
): void {
	db.prepare(
		"INSERT INTO drafts (assignment_id, project_id, kind, body, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)",
	).run(
		draft.assignmentId,
		draft.projectId,
		draft.kind,
		draft.body,
		draft.reason,
		now,
	);
}

export function listDrafts(db: PlannerDatabase, limit = 50): Draft[] {
	return db
		.prepare("SELECT * FROM drafts ORDER BY id DESC LIMIT ?")
		.all(limit)
		.map((row) => ({
			id: Number(row.id),
			assignmentId:
				row.assignment_id === null ? null : String(row.assignment_id),
			projectId: String(row.project_id),
			kind: String(row.kind),
			body: String(row.body),
			reason: String(row.reason),
			createdAt: Number(row.created_at),
		}));
}
