import type {
	Provenance,
	WorkCategory,
} from "../contract/planning-snapshot-schema";
import { phaseKeyOf } from "../decide/live-sessions";
import {
	jsonOrNull,
	num,
	type PlannerDatabase,
	type Row,
	str,
} from "./planner-database";

export type ReservationState = "active" | "uncertain" | "released";

export interface Reservation {
	id: number;
	projectId: string;
	planId: string;
	phaseId: string;
	key: string;
	workspaceId: string | null;
	owner: Provenance;
	branch: string | null;
	terminalId: string | null;
	launchId: string | null;
	agentSessionId: string | null;
	assignmentId: string | null;
	evidence: Record<string, unknown> | null;
	nextCheckAt: number;
	state: ReservationState;
	uncertainSince: number | null;
	slot: number | null;
	files: string[] | null;
	category: WorkCategory | null;
	createdAt: number;
	updatedAt: number;
	releasedAt: number | null;
	releaseReason: string | null;
}

export function toReservation(row: Row): Reservation {
	const projectId = String(row.project_id);
	const planId = String(row.plan_id);
	const phaseId = String(row.phase_id);
	return {
		id: Number(row.id),
		projectId,
		planId,
		phaseId,
		key: phaseKeyOf(projectId, planId, phaseId),
		workspaceId: str(row.workspace_id),
		owner: String(row.owner) as Provenance,
		branch: str(row.branch),
		terminalId: str(row.terminal_id),
		launchId: str(row.launch_id),
		agentSessionId: str(row.agent_session_id),
		assignmentId: str(row.assignment_id),
		evidence: jsonOrNull(row.evidence),
		nextCheckAt: Number(row.next_check_at),
		state: String(row.state) as ReservationState,
		uncertainSince: num(row.uncertain_since),
		slot: num(row.slot),
		files: jsonOrNull(row.files),
		category: (str(row.category) as WorkCategory | null) ?? null,
		createdAt: Number(row.created_at),
		updatedAt: Number(row.updated_at),
		releasedAt: num(row.released_at),
		releaseReason: str(row.release_reason),
	};
}

export function liveReservations(db: PlannerDatabase): Reservation[] {
	return db
		.prepare(
			"SELECT * FROM reservations WHERE state IN ('active', 'uncertain') ORDER BY id",
		)
		.all()
		.map(toReservation);
}

export function reservationFor(
	db: PlannerDatabase,
	projectId: string,
	planId: string,
	phaseId: string,
): Reservation | null {
	const row = db
		.prepare(
			"SELECT * FROM reservations WHERE project_id = ? AND plan_id = ? AND phase_id = ? AND state IN ('active', 'uncertain')",
		)
		.get(projectId, planId, phaseId);
	return row ? toReservation(row) : null;
}

export interface NewReservation {
	projectId: string;
	planId: string;
	phaseId: string;
	owner: Provenance;
	workspaceId?: string | null;
	branch?: string | null;
	terminalId?: string | null;
	launchId?: string | null;
	agentSessionId?: string | null;
	evidence?: Record<string, unknown> | null;
	nextCheckAt: number;
	slot?: number | null;
	files: string[] | null;
	category: WorkCategory | null;
}

export function isUniqueViolation(error: unknown): boolean {
	const text = `${(error as { code?: string })?.code ?? ""} ${(error as Error)?.message ?? ""}`;
	return /UNIQUE constraint failed|SQLITE_CONSTRAINT/i.test(text);
}

/**
 * Inserts the one live reservation of a phase. A second one, manual or automatic,
 * meets the unique index and gets the reservation that already holds the phase.
 */
export function insertReservation(
	db: PlannerDatabase,
	input: NewReservation,
	now: number,
): { reservation: Reservation; created: boolean } {
	const existing = reservationFor(
		db,
		input.projectId,
		input.planId,
		input.phaseId,
	);
	if (existing) return { reservation: existing, created: false };
	try {
		db.prepare(
			"INSERT INTO reservations (project_id, plan_id, phase_id, workspace_id, owner, branch, terminal_id, launch_id, agent_session_id, evidence, next_check_at, state, slot, files, category, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)",
		).run(
			input.projectId,
			input.planId,
			input.phaseId,
			input.workspaceId ?? null,
			input.owner,
			input.branch ?? null,
			input.terminalId ?? null,
			input.launchId ?? null,
			input.agentSessionId ?? null,
			input.evidence ? JSON.stringify(input.evidence) : null,
			input.nextCheckAt,
			input.slot ?? null,
			input.files ? JSON.stringify(input.files) : null,
			input.category,
			now,
			now,
		);
	} catch (error) {
		if (!isUniqueViolation(error)) throw error;
		const holder = reservationFor(
			db,
			input.projectId,
			input.planId,
			input.phaseId,
		);
		if (holder) return { reservation: holder, created: false };
		throw error;
	}
	const created = reservationFor(
		db,
		input.projectId,
		input.planId,
		input.phaseId,
	);
	if (!created) throw new Error("reservation vanished inside its transaction");
	return { reservation: created, created: true };
}

export function markUncertain(
	db: PlannerDatabase,
	id: number,
	now: number,
	nextCheckAt: number,
): void {
	db.prepare(
		"UPDATE reservations SET state = 'uncertain', uncertain_since = COALESCE(uncertain_since, ?), next_check_at = ?, updated_at = ? WHERE id = ? AND state IN ('active', 'uncertain')",
	).run(now, nextCheckAt, now, id);
}

export function markActive(
	db: PlannerDatabase,
	id: number,
	now: number,
	nextCheckAt: number,
	recipient?: {
		terminalId: string | null;
		launchId: string | null;
		agentSessionId: string | null;
		workspaceId: string | null;
	} | null,
): void {
	db.prepare(
		"UPDATE reservations SET state = 'active', uncertain_since = NULL, next_check_at = ?, updated_at = ?, terminal_id = COALESCE(?, terminal_id), launch_id = COALESCE(?, launch_id), agent_session_id = COALESCE(?, agent_session_id), workspace_id = COALESCE(?, workspace_id) WHERE id = ? AND state IN ('active', 'uncertain')",
	).run(
		nextCheckAt,
		now,
		recipient?.terminalId ?? null,
		recipient?.launchId ?? null,
		recipient?.agentSessionId ?? null,
		recipient?.workspaceId ?? null,
		id,
	);
}

export function setAssignmentOf(
	db: PlannerDatabase,
	reservationId: number,
	assignmentId: string,
): void {
	db.prepare("UPDATE reservations SET assignment_id = ? WHERE id = ?").run(
		assignmentId,
		reservationId,
	);
}

export function releaseReservation(
	db: PlannerDatabase,
	id: number,
	reason: string,
	now: number,
): boolean {
	return (
		db
			.prepare(
				"UPDATE reservations SET state = 'released', released_at = ?, release_reason = ?, updated_at = ? WHERE id = ? AND state IN ('active', 'uncertain')",
			)
			.run(now, reason, now, id).changes === 1
	);
}

export function releaseReservationByKey(
	db: PlannerDatabase,
	phaseKey: string,
	reason: string,
	now: number,
): boolean {
	const found = liveReservations(db).find((item) => item.key === phaseKey);
	return found ? releaseReservation(db, found.id, reason, now) : false;
}
