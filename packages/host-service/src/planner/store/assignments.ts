import { createHash } from "node:crypto";
import { relativePathSchema } from "../contract/planning-snapshot-schema";
import {
	jsonOrNull,
	num,
	type PlannerDatabase,
	type Row,
	str,
} from "./planner-database";

export const ASSIGNMENT_KINDS = ["start", "resume", "diagnose"] as const;
export type AssignmentKind = (typeof ASSIGNMENT_KINDS)[number];

/** The agent start an assignment belongs to; a resume or message needs both ids. */
export interface Recipient {
	workspaceId: string;
	terminalId: string;
	agentId: string;
	launchId: string;
	agentSessionId: string;
	startedAt: number;
}

export interface Assignment {
	id: string;
	reservationId: number;
	projectId: string;
	planId: string;
	phaseId: string;
	kind: AssignmentKind;
	goal: string;
	workspaceId: string | null;
	allowedFiles: string[];
	tests: string[];
	timeLimitMs: number;
	stopCondition: string;
	recipient: Recipient | null;
	createdAt: number;
	registeredAt: number | null;
	registrations: number;
}

export const MAX_ALLOWED_FILES = 200;
export const DEFAULT_TIME_LIMIT_MS = 2 * 60 * 60_000;

/** The same project, plan, phase and reservation always give the same id, so the executor knows a repeat. */
export function assignmentIdOf(
	projectId: string,
	planId: string,
	phaseId: string,
	reservationId: number,
): string {
	const hash = createHash("sha256")
		.update(`${projectId}\u0000${planId}\u0000${phaseId}\u0000${reservationId}`)
		.digest("hex")
		.slice(0, 24);
	return `asg_${hash}`;
}

const GOALS: Record<
	AssignmentKind,
	(ids: { plan: string; phase: string }) => string
> = {
	start: ({ plan, phase }) =>
		`Build phase ${phase} of plan ${plan} within the allowed files, run the listed tests, and stop at the stop condition.`,
	resume: ({ plan, phase }) =>
		`Continue the existing work on phase ${phase} of plan ${plan} in its own workspace, within the allowed files, and stop at the stop condition.`,
	diagnose: ({ plan, phase }) =>
		`Diagnose the shared failure of incident ${phase} (${plan}); report the cause, change nothing.`,
};

const STOP_CONDITIONS: Record<AssignmentKind, string> = {
	start:
		"A pull request is open and its checks were started, or the time limit is reached.",
	resume:
		"A pull request is open and its checks were started, or the time limit is reached.",
	diagnose: "A cause is reported, or the time limit is reached.",
};

/** Only paths inside the workspace; anything else is dropped, never passed on. */
export function allowedFilesFrom(files: string[] | null): string[] {
	return (files ?? [])
		.filter((path) => relativePathSchema.safeParse(path).success)
		.slice(0, MAX_ALLOWED_FILES);
}

/** Test names come from SolumDev's own list per project, never from project data. */
export function testsFrom(
	listed: readonly string[],
	configured: Record<string, readonly string[]>,
	projectId: string,
): string[] {
	const known = new Set(configured[projectId] ?? []);
	return listed.filter((name) => known.has(name));
}

export interface NewAssignment {
	reservationId: number;
	projectId: string;
	planId: string;
	phaseId: string;
	kind: AssignmentKind;
	workspaceId: string | null;
	files: string[] | null;
	tests: string[];
	timeLimitMs?: number;
	recipient?: Recipient | null;
}

export function toAssignment(row: Row): Assignment {
	return {
		id: String(row.id),
		reservationId: Number(row.reservation_id),
		projectId: String(row.project_id),
		planId: String(row.plan_id),
		phaseId: String(row.phase_id),
		kind: String(row.kind) as AssignmentKind,
		goal: String(row.goal),
		workspaceId: str(row.workspace_id),
		allowedFiles: jsonOrNull<string[]>(row.allowed_files) ?? [],
		tests: jsonOrNull<string[]>(row.tests) ?? [],
		timeLimitMs: Number(row.time_limit_ms),
		stopCondition: String(row.stop_condition),
		recipient: jsonOrNull<Recipient>(row.recipient),
		createdAt: Number(row.created_at),
		registeredAt: num(row.registered_at),
		registrations: Number(row.registrations ?? 0),
	};
}

/** One assignment per reservation; asking again returns the same one. */
export function ensureAssignment(
	db: PlannerDatabase,
	input: NewAssignment,
	now: number,
): Assignment {
	const id = assignmentIdOf(
		input.projectId,
		input.planId,
		input.phaseId,
		input.reservationId,
	);
	db.prepare(
		"INSERT INTO assignments (id, reservation_id, project_id, plan_id, phase_id, kind, goal, workspace_id, allowed_files, tests, time_limit_ms, stop_condition, recipient, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING",
	).run(
		id,
		input.reservationId,
		input.projectId,
		input.planId,
		input.phaseId,
		input.kind,
		GOALS[input.kind]({ plan: input.planId, phase: input.phaseId }),
		input.workspaceId,
		JSON.stringify(allowedFilesFrom(input.files)),
		JSON.stringify(input.tests),
		input.timeLimitMs ?? DEFAULT_TIME_LIMIT_MS,
		STOP_CONDITIONS[input.kind],
		input.recipient ? JSON.stringify(input.recipient) : null,
		now,
	);
	const row = db.prepare("SELECT * FROM assignments WHERE id = ?").get(id);
	if (!row) throw new Error(`assignment ${id} vanished inside its transaction`);
	return toAssignment(row);
}

export function getAssignment(
	db: PlannerDatabase,
	id: string,
): Assignment | null {
	const row = db.prepare("SELECT * FROM assignments WHERE id = ?").get(id);
	return row ? toAssignment(row) : null;
}

export function unregisteredAssignments(db: PlannerDatabase): Assignment[] {
	return db
		.prepare(
			"SELECT a.* FROM assignments a JOIN reservations r ON r.id = a.reservation_id WHERE a.registered_at IS NULL AND r.state IN ('active', 'uncertain') ORDER BY a.created_at",
		)
		.all()
		.map(toAssignment);
}

export function markRegistered(
	db: PlannerDatabase,
	id: string,
	now: number,
	recipient: Recipient | null,
): void {
	db.prepare(
		"UPDATE assignments SET registered_at = COALESCE(registered_at, ?), registrations = registrations + 1, recipient = COALESCE(?, recipient) WHERE id = ?",
	).run(now, recipient ? JSON.stringify(recipient) : null, id);
}
