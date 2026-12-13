import {
	HOST_BUSY_TIMEOUT_MS,
	immediate,
	MIGRATION_BUSY_TIMEOUT_MS,
	num,
	type PlannerDatabase,
} from "./planner-database";

/** Append only: each entry moves the schema one version up. planner.db never shares host.db's migrations. */
export const PLANNER_MIGRATIONS: string[] = [
	`
	CREATE TABLE lease (
		id INTEGER PRIMARY KEY CHECK (id = 1),
		holder TEXT NOT NULL,
		pid INTEGER NOT NULL,
		organization_id TEXT NOT NULL,
		mode TEXT NOT NULL,
		generation INTEGER NOT NULL,
		heartbeat_at INTEGER NOT NULL,
		expires_at INTEGER NOT NULL
	);
	CREATE TABLE controls (
		id INTEGER PRIMARY KEY CHECK (id = 1),
		emergency_stop INTEGER NOT NULL DEFAULT 0,
		new_starts_paused INTEGER NOT NULL DEFAULT 0,
		updated_at INTEGER NOT NULL
	);
	INSERT INTO controls (id, emergency_stop, new_starts_paused, updated_at) VALUES (1, 0, 0, 0);
	CREATE TABLE plan_pauses (
		plan_key TEXT PRIMARY KEY,
		paused_at INTEGER NOT NULL
	);
	CREATE TABLE priorities (
		phase_key TEXT PRIMARY KEY,
		rank INTEGER NOT NULL,
		set_at INTEGER NOT NULL
	);
	CREATE TABLE command_inbox (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		dedupe_key TEXT NOT NULL UNIQUE,
		kind TEXT NOT NULL,
		payload TEXT NOT NULL,
		organization_id TEXT,
		host_id TEXT,
		project_id TEXT,
		received_at INTEGER NOT NULL,
		applied_at INTEGER,
		result TEXT
	);
	CREATE TABLE reservations (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		project_id TEXT NOT NULL,
		plan_id TEXT NOT NULL,
		phase_id TEXT NOT NULL,
		workspace_id TEXT,
		owner TEXT NOT NULL CHECK (owner IN ('auto', 'manual', 'unknown')),
		branch TEXT,
		terminal_id TEXT,
		launch_id TEXT,
		agent_session_id TEXT,
		assignment_id TEXT,
		evidence TEXT,
		next_check_at INTEGER NOT NULL,
		state TEXT NOT NULL CHECK (state IN ('active', 'uncertain', 'released')),
		uncertain_since INTEGER,
		slot INTEGER,
		files TEXT,
		category TEXT,
		created_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL,
		released_at INTEGER,
		release_reason TEXT
	);
	CREATE UNIQUE INDEX reservations_one_live_per_phase
		ON reservations (project_id, plan_id, phase_id)
		WHERE state IN ('active', 'uncertain');
	CREATE TABLE assignments (
		id TEXT PRIMARY KEY,
		reservation_id INTEGER NOT NULL UNIQUE REFERENCES reservations (id),
		project_id TEXT NOT NULL,
		plan_id TEXT NOT NULL,
		phase_id TEXT NOT NULL,
		kind TEXT NOT NULL,
		goal TEXT NOT NULL,
		workspace_id TEXT,
		allowed_files TEXT NOT NULL,
		tests TEXT NOT NULL,
		time_limit_ms INTEGER NOT NULL,
		stop_condition TEXT NOT NULL,
		recipient TEXT,
		created_at INTEGER NOT NULL,
		registered_at INTEGER,
		registrations INTEGER NOT NULL DEFAULT 0
	);
	CREATE TABLE drafts (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		assignment_id TEXT,
		project_id TEXT NOT NULL,
		kind TEXT NOT NULL,
		body TEXT NOT NULL,
		reason TEXT NOT NULL,
		created_at INTEGER NOT NULL
	);
	CREATE TABLE executor_registrations (
		assignment_id TEXT PRIMARY KEY,
		payload TEXT NOT NULL,
		state TEXT NOT NULL,
		registered_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL
	);
	CREATE TABLE decisions (
		phase_key TEXT PRIMARY KEY,
		project_id TEXT NOT NULL,
		plan_id TEXT NOT NULL,
		phase_id TEXT NOT NULL,
		current TEXT NOT NULL,
		previous TEXT,
		decided_at INTEGER NOT NULL,
		changed_at INTEGER NOT NULL
	);
	CREATE TABLE project_status (
		project_id TEXT PRIMARY KEY,
		snapshot_id TEXT,
		measured_at INTEGER,
		read_at INTEGER NOT NULL,
		problem TEXT,
		problems TEXT,
		comparison TEXT,
		updated_at INTEGER NOT NULL
	);
	CREATE TABLE rounds (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		generation INTEGER NOT NULL,
		started_at INTEGER NOT NULL,
		finished_at INTEGER,
		ok INTEGER NOT NULL DEFAULT 0,
		summary TEXT
	);
	`,
	`
	CREATE TABLE pull_request_checks (
		project_id TEXT NOT NULL,
		number INTEGER NOT NULL,
		plan_id TEXT,
		phase_id TEXT,
		head_sha TEXT,
		tested_base_sha TEXT,
		run_id TEXT,
		attempt INTEGER,
		state TEXT NOT NULL,
		state_since INTEGER,
		failing_step TEXT,
		error_signature TEXT,
		last_progress_at INTEGER,
		process_active INTEGER,
		shared_infra INTEGER,
		verdict TEXT NOT NULL,
		verdict_since INTEGER,
		last_failed_head_sha TEXT,
		first_seen_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL,
		PRIMARY KEY (project_id, number)
	);
	CREATE TABLE problems (
		key TEXT PRIMARY KEY,
		project_id TEXT NOT NULL,
		kind TEXT NOT NULL,
		subject TEXT NOT NULL,
		head_sha TEXT,
		occurrence INTEGER NOT NULL,
		open INTEGER NOT NULL,
		opened_at INTEGER NOT NULL,
		closed_at INTEGER
	);
	CREATE TABLE incidents (
		id TEXT PRIMARY KEY,
		project_id TEXT NOT NULL,
		failing_step TEXT NOT NULL,
		error_signature TEXT NOT NULL,
		cause TEXT NOT NULL DEFAULT 'unknown',
		state TEXT NOT NULL,
		occurrence INTEGER NOT NULL,
		opened_at INTEGER NOT NULL,
		resolved_at INTEGER,
		diagnosis_assignment_id TEXT,
		diagnosis_note TEXT,
		updated_at INTEGER NOT NULL,
		UNIQUE (project_id, failing_step, error_signature)
	);
	CREATE TABLE incident_pull_requests (
		incident_id TEXT NOT NULL REFERENCES incidents (id),
		number INTEGER NOT NULL,
		head_sha TEXT,
		added_at INTEGER NOT NULL,
		PRIMARY KEY (incident_id, number)
	);
	CREATE TABLE repair_attempts (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		project_id TEXT NOT NULL,
		number INTEGER NOT NULL,
		attempt INTEGER NOT NULL,
		failed_head_sha TEXT NOT NULL,
		head_sha TEXT NOT NULL,
		base_sha TEXT,
		probe_test TEXT,
		state TEXT NOT NULL,
		started_at INTEGER NOT NULL,
		finished_at INTEGER,
		UNIQUE (project_id, number, head_sha)
	);
	CREATE TABLE outbox (
		id TEXT PRIMARY KEY,
		project_id TEXT NOT NULL,
		kind TEXT NOT NULL,
		subject TEXT NOT NULL,
		head_sha TEXT,
		occurrence INTEGER NOT NULL,
		is_action INTEGER NOT NULL,
		params TEXT NOT NULL,
		created_at INTEGER NOT NULL,
		delivered_at INTEGER,
		read_at INTEGER
	);
	CREATE TABLE local_notifications (
		notification_id TEXT PRIMARY KEY REFERENCES outbox (id),
		delivered_at INTEGER NOT NULL
	);
	`,
];

export const PLANNER_SCHEMA_VERSION = PLANNER_MIGRATIONS.length;

export class PlannerSchemaTooNewError extends Error {
	constructor(readonly found: number) {
		super(
			`planner.db has schema ${found}, this planner knows ${PLANNER_SCHEMA_VERSION}`,
		);
	}
}

export function readSchemaVersion(db: PlannerDatabase): number | null {
	const table = db
		.prepare(
			"SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_version'",
		)
		.get();
	if (!table) return null;
	return num(
		db.prepare("SELECT version FROM schema_version WHERE id = 1").get()
			?.version,
	);
}

export type SchemaFit = "ok" | "planner-too-old" | "planner-too-new" | "empty";

/** Too old: the database is newer than this planner. Too new: nobody migrated it to this planner yet. */
export function schemaFit(found: number | null): SchemaFit {
	if (found === null) return "empty";
	if (found > PLANNER_SCHEMA_VERSION) return "planner-too-old";
	if (found < PLANNER_SCHEMA_VERSION) return "planner-too-new";
	return "ok";
}

/**
 * Migrates under SQLite's own write lock: the version is read inside the same
 * `BEGIN IMMEDIATE` that applies the steps, so two hosts never both migrate.
 */
export function migratePlannerDatabase(
	db: PlannerDatabase,
	now: number,
): number {
	db.exec(`PRAGMA busy_timeout = ${MIGRATION_BUSY_TIMEOUT_MS}`);
	try {
		return immediate(db, () => {
			db.exec(
				"CREATE TABLE IF NOT EXISTS schema_version (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
			);
			const found =
				num(
					db.prepare("SELECT version FROM schema_version WHERE id = 1").get()
						?.version,
				) ?? 0;
			if (found > PLANNER_SCHEMA_VERSION) {
				throw new PlannerSchemaTooNewError(found);
			}
			for (let step = found; step < PLANNER_SCHEMA_VERSION; step += 1) {
				db.exec(PLANNER_MIGRATIONS[step] ?? "");
			}
			if (found !== PLANNER_SCHEMA_VERSION) {
				db.prepare(
					"INSERT INTO schema_version (id, version, updated_at) VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET version = excluded.version, updated_at = excluded.updated_at",
				).run(PLANNER_SCHEMA_VERSION, now);
			}
			return PLANNER_SCHEMA_VERSION;
		});
	} finally {
		db.exec(`PRAGMA busy_timeout = ${HOST_BUSY_TIMEOUT_MS}`);
	}
}
