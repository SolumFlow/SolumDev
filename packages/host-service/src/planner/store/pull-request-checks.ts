import type { SnapshotPullRequest } from "../contract/planning-snapshot-schema";
import type { ClassifiedCheck } from "../monitor/classify-pull-request-checks";
import { num, type PlannerDatabase, type Row, str } from "./planner-database";

export interface StoredCheck {
	projectId: string;
	number: number;
	planId: string | null;
	phaseId: string | null;
	headSha: string | null;
	testedBaseSha: string | null;
	runId: string | null;
	attempt: number | null;
	state: SnapshotPullRequest["state"];
	failingStep: string | null;
	errorSignature: string | null;
	verdict: ClassifiedCheck["verdict"];
	verdictSince: number | null;
	waitedMs: number | null;
	lastFailedHeadSha: string | null;
	firstSeenAt: number;
	updatedAt: number;
}

const iso = (value: string | null | undefined): number | null => {
	if (!value) return null;
	const at = Date.parse(value);
	return Number.isFinite(at) ? at : null;
};

const toCheck = (row: Row, now: number): StoredCheck => {
	const since = num(row.verdict_since);
	return {
		projectId: str(row.project_id) ?? "",
		number: num(row.number) ?? 0,
		planId: str(row.plan_id),
		phaseId: str(row.phase_id),
		headSha: str(row.head_sha),
		testedBaseSha: str(row.tested_base_sha),
		runId: str(row.run_id),
		attempt: num(row.attempt),
		state: (str(row.state) ?? "running") as StoredCheck["state"],
		failingStep: str(row.failing_step),
		errorSignature: str(row.error_signature),
		verdict: (str(row.verdict) ?? "running") as StoredCheck["verdict"],
		verdictSince: since,
		waitedMs: since === null ? null : Math.max(0, now - since),
		lastFailedHeadSha: str(row.last_failed_head_sha),
		firstSeenAt: num(row.first_seen_at) ?? 0,
		updatedAt: num(row.updated_at) ?? 0,
	};
};

export function readCheck(
	db: PlannerDatabase,
	projectId: string,
	number: number,
	now: number,
): StoredCheck | null {
	const row = db
		.prepare(
			"SELECT * FROM pull_request_checks WHERE project_id = ? AND number = ?",
		)
		.get(projectId, number);
	return row ? toCheck(row, now) : null;
}

export function readChecks(db: PlannerDatabase, now: number): StoredCheck[] {
	return db
		.prepare("SELECT * FROM pull_request_checks ORDER BY project_id, number")
		.all()
		.map((row) => toCheck(row, now));
}

/** Per pull request the head, the tested base, the run and the attempt; a failure remembers its head. */
export function storeCheck(
	db: PlannerDatabase,
	projectId: string,
	pr: SnapshotPullRequest,
	classified: ClassifiedCheck,
	now: number,
): StoredCheck {
	const before = readCheck(db, projectId, pr.number, now);
	const lastFailed =
		pr.state === "failed" ? pr.headSha : (before?.lastFailedHeadSha ?? null);
	db.prepare(
		`INSERT INTO pull_request_checks (project_id, number, plan_id, phase_id, head_sha, tested_base_sha, run_id, attempt, state, state_since, failing_step, error_signature, last_progress_at, process_active, shared_infra, verdict, verdict_since, last_failed_head_sha, first_seen_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT (project_id, number) DO UPDATE SET plan_id = excluded.plan_id, phase_id = excluded.phase_id, head_sha = excluded.head_sha, tested_base_sha = excluded.tested_base_sha, run_id = excluded.run_id, attempt = excluded.attempt, state = excluded.state, state_since = excluded.state_since, failing_step = excluded.failing_step, error_signature = excluded.error_signature, last_progress_at = excluded.last_progress_at, process_active = excluded.process_active, shared_infra = excluded.shared_infra, verdict = excluded.verdict, verdict_since = excluded.verdict_since, last_failed_head_sha = excluded.last_failed_head_sha, updated_at = excluded.updated_at`,
	).run(
		projectId,
		pr.number,
		pr.planId ?? null,
		pr.phaseId ?? null,
		pr.headSha,
		pr.testedBaseSha,
		pr.runId,
		pr.attempt,
		pr.state,
		iso(pr.stateSince),
		pr.failingStep ?? null,
		pr.errorSignature ?? null,
		iso(pr.lastProgressAt),
		pr.processActive == null ? null : pr.processActive ? 1 : 0,
		pr.sharedInfra == null ? null : pr.sharedInfra ? 1 : 0,
		classified.verdict,
		classified.since,
		lastFailed,
		before?.firstSeenAt ?? now,
		now,
	);
	return readCheck(db, projectId, pr.number, now) as StoredCheck;
}
