import type { RepairAttempt, RepairState } from "../monitor/repair-gate";
import { num, type PlannerDatabase, type Row, str } from "./planner-database";

const toAttempt = (row: Row): RepairAttempt => ({
	attempt: num(row.attempt) ?? 1,
	failedHeadSha: str(row.failed_head_sha) ?? "",
	headSha: str(row.head_sha) ?? "",
	baseSha: str(row.base_sha),
	probeTest: str(row.probe_test),
	state: (str(row.state) ?? "probe") as RepairState,
});

export function readRepairAttempts(
	db: PlannerDatabase,
	projectId: string,
	number: number,
): RepairAttempt[] {
	return db
		.prepare(
			"SELECT * FROM repair_attempts WHERE project_id = ? AND number = ? ORDER BY attempt",
		)
		.all(projectId, number)
		.map(toAttempt);
}

export function startRepairAttempt(
	db: PlannerDatabase,
	projectId: string,
	number: number,
	attempt: Omit<RepairAttempt, "state">,
	now: number,
): void {
	db.prepare(
		"INSERT INTO repair_attempts (project_id, number, attempt, failed_head_sha, head_sha, base_sha, probe_test, state, started_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'probe', ?) ON CONFLICT (project_id, number, head_sha) DO NOTHING",
	).run(
		projectId,
		number,
		attempt.attempt,
		attempt.failedHeadSha,
		attempt.headSha,
		attempt.baseSha,
		attempt.probeTest,
		now,
	);
}

export function finishRepairAttempt(
	db: PlannerDatabase,
	projectId: string,
	number: number,
	attempt: number,
	state: Exclude<RepairState, "probe">,
	now: number,
): void {
	db.prepare(
		"UPDATE repair_attempts SET state = ?, finished_at = ? WHERE project_id = ? AND number = ? AND attempt = ? AND state = 'probe'",
	).run(state, now, projectId, number, attempt);
}
