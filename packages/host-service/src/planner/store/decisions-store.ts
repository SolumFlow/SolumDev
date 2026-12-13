import type { SnapshotProblem } from "../contract/parse-planning-snapshot";
import type { LegacyComparison } from "../decide/compare-with-legacy";
import type { PhaseDecision } from "../decide/decide-phases";
import { jsonOrNull, num, type PlannerDatabase, str } from "./planner-database";

export interface StoredDecision {
	key: string;
	current: PhaseDecision;
	previous: PhaseDecision | null;
	decidedAt: number;
	changedAt: number;
}

const sameDecision = (a: PhaseDecision, b: PhaseDecision) =>
	a.decision === b.decision &&
	a.reason.code === b.reason.code &&
	JSON.stringify(a.reason.params) === JSON.stringify(b.reason.params) &&
	a.wouldBe === b.wouldBe &&
	a.owner === b.owner;

/** Keeps the earlier decision beside the new one; returns the keys whose decision changed. */
export function storeDecisions(
	db: PlannerDatabase,
	decisions: PhaseDecision[],
	now: number,
): string[] {
	const changed: string[] = [];
	const read = db.prepare("SELECT current FROM decisions WHERE phase_key = ?");
	const write = db.prepare(
		"INSERT INTO decisions (phase_key, project_id, plan_id, phase_id, current, previous, decided_at, changed_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?) ON CONFLICT (phase_key) DO UPDATE SET current = excluded.current, previous = CASE WHEN ? = 1 THEN decisions.current ELSE decisions.previous END, decided_at = excluded.decided_at, changed_at = CASE WHEN ? = 1 THEN excluded.changed_at ELSE decisions.changed_at END",
	);
	for (const decision of decisions) {
		const before = jsonOrNull<PhaseDecision>(read.get(decision.key)?.current);
		const differs = !before || !sameDecision(before, decision);
		if (differs) changed.push(decision.key);
		write.run(
			decision.key,
			decision.projectId,
			decision.planId,
			decision.phaseId,
			JSON.stringify(decision),
			now,
			now,
			before && differs ? 1 : 0,
			differs ? 1 : 0,
		);
	}
	return changed;
}

export function readDecisions(db: PlannerDatabase): StoredDecision[] {
	return db
		.prepare("SELECT * FROM decisions ORDER BY project_id, plan_id, phase_id")
		.all()
		.map((row) => ({
			key: String(row.phase_key),
			current: jsonOrNull<PhaseDecision>(row.current) as PhaseDecision,
			previous: jsonOrNull<PhaseDecision>(row.previous),
			decidedAt: Number(row.decided_at),
			changedAt: Number(row.changed_at),
		}));
}

export function knownPhasesOf(
	db: PlannerDatabase,
	projectId: string,
): { planId: string; phaseId: string }[] {
	return db
		.prepare("SELECT plan_id, phase_id FROM decisions WHERE project_id = ?")
		.all(projectId)
		.map((row) => ({
			planId: String(row.plan_id),
			phaseId: String(row.phase_id),
		}));
}

export interface ProjectStatus {
	projectId: string;
	snapshotId: string | null;
	measuredAt: number | null;
	readAt: number;
	problem: SnapshotProblem | null;
	problems: SnapshotProblem[];
	comparison: LegacyComparison | null;
}

export function storeProjectStatus(
	db: PlannerDatabase,
	status: ProjectStatus,
	now: number,
): void {
	db.prepare(
		"INSERT INTO project_status (project_id, snapshot_id, measured_at, read_at, problem, problems, comparison, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (project_id) DO UPDATE SET snapshot_id = COALESCE(excluded.snapshot_id, project_status.snapshot_id), measured_at = COALESCE(excluded.measured_at, project_status.measured_at), read_at = excluded.read_at, problem = excluded.problem, problems = excluded.problems, comparison = COALESCE(excluded.comparison, project_status.comparison), updated_at = excluded.updated_at",
	).run(
		status.projectId,
		status.snapshotId,
		status.measuredAt,
		status.readAt,
		status.problem ? JSON.stringify(status.problem) : null,
		JSON.stringify(status.problems),
		status.comparison ? JSON.stringify(status.comparison) : null,
		now,
	);
}

export function readProjectStatuses(db: PlannerDatabase): ProjectStatus[] {
	return db
		.prepare("SELECT * FROM project_status ORDER BY project_id")
		.all()
		.map((row) => ({
			projectId: String(row.project_id),
			snapshotId: str(row.snapshot_id),
			measuredAt: num(row.measured_at),
			readAt: Number(row.read_at),
			problem: jsonOrNull<SnapshotProblem>(row.problem),
			problems: jsonOrNull<SnapshotProblem[]>(row.problems) ?? [],
			comparison: jsonOrNull<LegacyComparison>(row.comparison),
		}));
}

export function startRound(
	db: PlannerDatabase,
	generation: number,
	now: number,
): number {
	db.prepare("INSERT INTO rounds (generation, started_at) VALUES (?, ?)").run(
		generation,
		now,
	);
	const row = db.prepare("SELECT MAX(id) AS id FROM rounds").get();
	db.prepare("DELETE FROM rounds WHERE id < ?").run(Number(row?.id ?? 0) - 500);
	return Number(row?.id ?? 0);
}

export function finishRound(
	db: PlannerDatabase,
	id: number,
	now: number,
	summary: Record<string, unknown>,
): void {
	db.prepare(
		"UPDATE rounds SET finished_at = ?, ok = 1, summary = ? WHERE id = ?",
	).run(now, JSON.stringify(summary), id);
}

export interface RoundRow {
	id: number;
	generation: number;
	startedAt: number;
	finishedAt: number | null;
	ok: boolean;
	summary: Record<string, unknown> | null;
}

export function lastRounds(db: PlannerDatabase): {
	last: RoundRow | null;
	lastOk: RoundRow | null;
} {
	const toRound = (
		row: Record<string, unknown> | undefined,
	): RoundRow | null =>
		row
			? {
					id: Number(row.id),
					generation: Number(row.generation),
					startedAt: Number(row.started_at),
					finishedAt: num(row.finished_at as number | null),
					ok: Number(row.ok) === 1,
					summary: jsonOrNull(row.summary as string | null),
				}
			: null;
	return {
		last: toRound(
			db.prepare("SELECT * FROM rounds ORDER BY id DESC LIMIT 1").get(),
		),
		lastOk: toRound(
			db
				.prepare("SELECT * FROM rounds WHERE ok = 1 ORDER BY id DESC LIMIT 1")
				.get(),
		),
	};
}
