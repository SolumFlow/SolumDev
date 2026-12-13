import type { IncidentGroup } from "../monitor/group-incidents";
import { num, type PlannerDatabase, type Row, str } from "./planner-database";

export interface Incident {
	id: string;
	projectId: string;
	failingStep: string;
	errorSignature: string;
	cause: "unknown" | string;
	state: "open" | "resolved";
	occurrence: number;
	openedAt: number;
	resolvedAt: number | null;
	diagnosisAssignmentId: string | null;
	diagnosisNote: string | null;
	numbers: number[];
}

const toIncident = (db: PlannerDatabase, row: Row): Incident => {
	const id = str(row.id) ?? "";
	return {
		id,
		projectId: str(row.project_id) ?? "",
		failingStep: str(row.failing_step) ?? "",
		errorSignature: str(row.error_signature) ?? "",
		cause: str(row.cause) ?? "unknown",
		state: str(row.state) === "resolved" ? "resolved" : "open",
		occurrence: num(row.occurrence) ?? 1,
		openedAt: num(row.opened_at) ?? 0,
		resolvedAt: num(row.resolved_at),
		diagnosisAssignmentId: str(row.diagnosis_assignment_id),
		diagnosisNote: str(row.diagnosis_note),
		numbers: db
			.prepare(
				"SELECT number FROM incident_pull_requests WHERE incident_id = ? ORDER BY number",
			)
			.all(id)
			.map((item) => num(item.number) ?? 0),
	};
};

export function readIncidents(
	db: PlannerDatabase,
	projectId?: string,
): Incident[] {
	const rows = projectId
		? db
				.prepare(
					"SELECT * FROM incidents WHERE project_id = ? ORDER BY opened_at",
				)
				.all(projectId)
		: db.prepare("SELECT * FROM incidents ORDER BY opened_at").all();
	return rows.map((row) => toIncident(db, row));
}

export function openIncidentIds(
	db: PlannerDatabase,
	projectId: string,
): Set<string> {
	return new Set(
		db
			.prepare(
				"SELECT id FROM incidents WHERE project_id = ? AND state = 'open'",
			)
			.all(projectId)
			.map((row) => String(row.id)),
	);
}

/**
 * Opens the incident or adds pull requests to it. A resolved incident that comes back opens
 * again with a higher occurrence and a fresh diagnosis slot; its cause stays unknown.
 */
export function upsertIncident(
	db: PlannerDatabase,
	projectId: string,
	group: IncidentGroup,
	heads: Map<number, string | null>,
	now: number,
): { incident: Incident; opened: boolean } {
	const row = db.prepare("SELECT * FROM incidents WHERE id = ?").get(group.id);
	let opened = false;
	if (!row) {
		db.prepare(
			"INSERT INTO incidents (id, project_id, failing_step, error_signature, state, occurrence, opened_at, updated_at) VALUES (?, ?, ?, ?, 'open', 1, ?, ?)",
		).run(
			group.id,
			projectId,
			group.failingStep,
			group.errorSignature,
			now,
			now,
		);
		opened = true;
	} else if (str(row.state) === "resolved") {
		db.prepare(
			"UPDATE incidents SET state = 'open', occurrence = occurrence + 1, opened_at = ?, resolved_at = NULL, cause = 'unknown', diagnosis_assignment_id = NULL, diagnosis_note = NULL, updated_at = ? WHERE id = ?",
		).run(now, now, group.id);
		db.prepare("DELETE FROM incident_pull_requests WHERE incident_id = ?").run(
			group.id,
		);
		opened = true;
	}
	for (const number of group.numbers) {
		db.prepare(
			"INSERT INTO incident_pull_requests (incident_id, number, head_sha, added_at) VALUES (?, ?, ?, ?) ON CONFLICT (incident_id, number) DO UPDATE SET head_sha = excluded.head_sha",
		).run(group.id, number, heads.get(number) ?? null, now);
	}
	const incident = toIncident(
		db,
		db.prepare("SELECT * FROM incidents WHERE id = ?").get(group.id) as Row,
	);
	return { incident, opened };
}

export function resolveIncident(
	db: PlannerDatabase,
	id: string,
	now: number,
): void {
	db.prepare(
		"UPDATE incidents SET state = 'resolved', resolved_at = ?, updated_at = ? WHERE id = ? AND state = 'open'",
	).run(now, now, id);
}

export function setDiagnosis(
	db: PlannerDatabase,
	id: string,
	assignmentId: string | null,
	note: string | null,
	now: number,
): void {
	db.prepare(
		"UPDATE incidents SET diagnosis_assignment_id = COALESCE(?, diagnosis_assignment_id), diagnosis_note = ?, updated_at = ? WHERE id = ?",
	).run(assignmentId, note, now, id);
}
