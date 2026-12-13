import {
	type DecideInput,
	decidePhases,
	type PhaseDecision,
} from "../decide/decide-phases";
import { countsAsOwn, phaseKeyOf } from "../decide/live-sessions";
import type { Executor } from "../executor/executor";
import {
	type Assignment,
	ensureAssignment,
	markRegistered,
	testsFrom,
} from "../store/assignments";
import { emergencyStopRequested, readControls } from "../store/command-inbox";
import type { PlannerDatabase } from "../store/planner-database";
import {
	insertReservation,
	liveReservations,
	markActive,
	releaseReservation,
	setAssignmentOf,
} from "../store/reservations";
import { reservationViews } from "./round-inputs";

export type ReserveOutcome =
	| { kind: "registered"; key: string; assignmentId: string }
	| { kind: "skipped"; key: string; why: string };

export interface ReserveArgs {
	db: PlannerDatabase;
	executor: Executor;
	decision: PhaseDecision;
	/** The inputs of this round; reservations and controls are read again inside the transaction. */
	round: DecideInput;
	testsPerProject: Record<string, string[]>;
	now: () => number;
	inLease: <T>(fn: () => T) => T;
	/** Read right before the executor gets it: capacity, machine and a manual start on this phase. */
	recheck: () => Promise<{
		most: number;
		machineBusy: boolean;
		manualOnPhase: (key: string) => boolean;
	}>;
}

/**
 * Reserves the phase and its place in one transaction. Inside it the stop, the pauses, the
 * reservations, the generation and the capacity are read again and the decision for this
 * phase is made again. Right before the executor gets it, capacity and the stop are checked
 * once more.
 */
export async function reserveAndRegister(
	args: ReserveArgs,
): Promise<ReserveOutcome> {
	const { db, decision } = args;
	const key = decision.key;
	const reserved = args.inLease(() => {
		if (emergencyStopRequested(db)) return { why: "emergency-stop" };
		const controls = readControls(db);
		const live = liveReservations(db);
		const again = decidePhases({
			...args.round,
			now: args.now(),
			reservations: reservationViews(live),
			controls,
		});
		if (!again.proposals.includes(key)) {
			const now = again.decisions.find((item) => item.key === key);
			return { why: `decision-changed:${now?.reason.code ?? "gone"}` };
		}
		const { reservation, created } = insertReservation(
			db,
			{
				projectId: decision.projectId,
				planId: decision.planId,
				phaseId: decision.phaseId,
				owner: "auto",
				evidence: {
					source: decision.source,
					measuredAt: decision.measuredAt,
					reason: decision.reason.code,
				},
				nextCheckAt: decision.nextCheckAt,
				slot: live.filter((item) => countsAsOwn(item.owner)).length + 1,
				files: decision.files,
				category: decision.category,
			},
			args.now(),
		);
		if (!created) return { why: `already-reserved:${reservation.owner}` };
		const assignment = ensureAssignment(
			db,
			{
				reservationId: reservation.id,
				projectId: decision.projectId,
				planId: decision.planId,
				phaseId: decision.phaseId,
				kind: decision.decision === "resume" ? "resume" : "start",
				workspaceId: null,
				files: decision.files,
				tests: testsFrom(
					args.testsPerProject[decision.projectId] ?? [],
					args.testsPerProject,
					decision.projectId,
				),
			},
			args.now(),
		);
		setAssignmentOf(db, reservation.id, assignment.id);
		return {
			why: null,
			assignment,
			ownBefore: live.filter((item) => countsAsOwn(item.owner)).length,
		};
	});
	if (reserved.why !== null) return { kind: "skipped", key, why: reserved.why };
	const { assignment, ownBefore } = reserved as {
		assignment: Assignment;
		ownBefore: number;
	};

	const fresh = await args.recheck();
	const stopReason = args.inLease(() =>
		emergencyStopRequested(db)
			? "emergency-stop"
			: fresh.manualOnPhase(key)
				? "manual-start"
				: ownBefore >= fresh.most
					? "capacity-changed"
					: fresh.machineBusy
						? "machine-busy"
						: null,
	);
	if (stopReason) {
		args.inLease(() =>
			releaseReservation(db, assignment.reservationId, stopReason, args.now()),
		);
		return { kind: "skipped", key, why: stopReason };
	}
	const result = await args.executor.register(assignment);
	args.inLease(() => {
		markRegistered(db, assignment.id, args.now(), result.recipient);
		markActive(
			db,
			assignment.reservationId,
			args.now(),
			decision.nextCheckAt,
			result.recipient,
		);
	});
	return { kind: "registered", key, assignmentId: assignment.id };
}

export const keyOf = (
	decision: Pick<PhaseDecision, "projectId" | "planId" | "phaseId">,
) => phaseKeyOf(decision.projectId, decision.planId, decision.phaseId);
