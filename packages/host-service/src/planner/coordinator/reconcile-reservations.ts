import { type LiveSession, phaseKeyOf } from "../decide/live-sessions";
import type { Executor, ExecutorStatus } from "../executor/executor";
import {
	getAssignment,
	markRegistered,
	unregisteredAssignments,
} from "../store/assignments";
import type { PlannerDatabase } from "../store/planner-database";
import {
	insertReservation,
	liveReservations,
	markActive,
	markUncertain,
	releaseReservation,
} from "../store/reservations";

export type Checked = ExecutorStatus | "unreachable";

/** Asks the executor about every automatic reservation, outside any transaction. */
export async function checkExecutor(
	db: PlannerDatabase,
	executor: Executor | null,
): Promise<Map<number, Checked>> {
	const checked = new Map<number, Checked>();
	if (!executor) return checked;
	for (const reservation of liveReservations(db)) {
		if (reservation.owner === "manual" || !reservation.assignmentId) continue;
		try {
			checked.set(
				reservation.id,
				await executor.status(reservation.assignmentId),
			);
		} catch {
			checked.set(reservation.id, "unreachable");
		}
	}
	return checked;
}

/**
 * Brings reservations in line with what is known; call inside the lease. A stopped or parked
 * executor frees its place, an unreachable one leaves the phase taken but uncertain, and a
 * manual session that appeared is written down so no automatic start can take its phase.
 */
export function reconcileReservations(args: {
	db: PlannerDatabase;
	checked: Map<number, Checked>;
	sessions: LiveSession[];
	now: number;
	nextCheckAt: number;
}): { reregister: string[]; changedProjects: Set<string> } {
	const { db, checked, sessions, now, nextCheckAt } = args;
	const reregister: string[] = [];
	const changedProjects = new Set<string>();
	const manualByKey = new Map<string, LiveSession>();
	for (const session of sessions) {
		if (session.owner === "manual" && session.phaseId) {
			manualByKey.set(
				phaseKeyOf(session.projectId, session.planId, session.phaseId),
				session,
			);
		}
	}
	for (const reservation of liveReservations(db)) {
		if (reservation.owner === "manual") {
			if (!manualByKey.has(reservation.key)) {
				releaseReservation(db, reservation.id, "manual-session-gone", now);
				changedProjects.add(reservation.projectId);
			}
			continue;
		}
		const status = checked.get(reservation.id);
		if (status === undefined) continue;
		if (status === "stopped" || status === "parked") {
			releaseReservation(db, reservation.id, `executor-${status}`, now);
			changedProjects.add(reservation.projectId);
		} else if (status === "unreachable") {
			if (reservation.state !== "uncertain") {
				changedProjects.add(reservation.projectId);
			}
			markUncertain(db, reservation.id, now, nextCheckAt);
		} else if (status === "unknown") {
			if (reservation.assignmentId) reregister.push(reservation.assignmentId);
		} else {
			if (reservation.state === "uncertain") {
				changedProjects.add(reservation.projectId);
			}
			markActive(db, reservation.id, now, nextCheckAt);
		}
	}
	for (const assignment of unregisteredAssignments(db)) {
		if (!reregister.includes(assignment.id)) reregister.push(assignment.id);
	}
	for (const [key, session] of manualByKey) {
		const result = insertReservation(
			db,
			{
				projectId: session.projectId,
				planId: session.planId,
				phaseId: session.phaseId as string,
				owner: "manual",
				workspaceId: session.workspaceId ?? null,
				terminalId: session.terminalId ?? null,
				launchId: session.launchId ?? null,
				agentSessionId: session.agentSessionId ?? null,
				evidence: { source: "progress-report", key },
				nextCheckAt,
				files: null,
				category: null,
			},
			now,
		);
		if (result.created) changedProjects.add(session.projectId);
	}
	return { reregister, changedProjects };
}

/**
 * Registers an assignment again after a crash or an executor that lost it. The fixed id makes
 * this a repeat the executor recognises, never a second assignment.
 */
export async function registerAgain(args: {
	db: PlannerDatabase;
	executor: Executor;
	assignmentIds: string[];
	now: () => number;
	nextCheckAt: number;
	inLease: <T>(fn: () => T) => T;
}): Promise<number> {
	let done = 0;
	for (const id of args.assignmentIds) {
		const assignment = getAssignment(args.db, id);
		if (!assignment) continue;
		let result: Awaited<ReturnType<Executor["register"]>>;
		try {
			result = await args.executor.register(assignment);
		} catch {
			args.inLease(() =>
				markUncertain(
					args.db,
					assignment.reservationId,
					args.now(),
					args.nextCheckAt,
				),
			);
			continue;
		}
		if (!result.accepted) continue;
		args.inLease(() => {
			markRegistered(args.db, id, args.now(), result.recipient);
			markActive(
				args.db,
				assignment.reservationId,
				args.now(),
				args.nextCheckAt,
				result.recipient,
			);
		});
		done += 1;
	}
	return done;
}
