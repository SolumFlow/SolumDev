import type { PlanningSnapshot } from "../contract/parse-planning-snapshot";
import type { MachineVerdict, ReservationView } from "../decide/decide-phases";
import type { SessionReport } from "../decide/live-sessions";
import type { Reservation } from "../store/reservations";

export interface MachineReading {
	freeMemoryPercent: number | null;
	load15: number | null;
	cores: number;
	measuredAt: number;
}

/** Without a reading the machine counts as busy: a missing proof never starts work. */
export function machineVerdict(
	reading: MachineReading | null,
	limits: { minFreeMemoryPercent: number; maxLoadPerCore: number },
): MachineVerdict {
	if (
		!reading ||
		reading.freeMemoryPercent === null ||
		reading.load15 === null
	) {
		return {
			busy: true,
			measuredAt: reading?.measuredAt ?? null,
			freeMemoryPercent: reading?.freeMemoryPercent ?? null,
			load15: reading?.load15 ?? null,
		};
	}
	return {
		busy:
			reading.freeMemoryPercent < limits.minFreeMemoryPercent ||
			reading.load15 > reading.cores * limits.maxLoadPerCore,
		measuredAt: reading.measuredAt,
		freeMemoryPercent: reading.freeMemoryPercent,
		load15: reading.load15,
	};
}

/** The sessions a snapshot names, beside the ones the host sees itself. */
export function sessionsFromSnapshot(
	snapshot: PlanningSnapshot,
): SessionReport[] {
	return snapshot.sessions.map((session) => ({
		projectId: snapshot.projectId,
		planId: session.planId,
		phaseId: session.phaseId,
		state: session.state,
		agentAlive: session.alive ?? null,
		owner: session.owner,
		workspaceId: session.workspace ?? null,
		agentSessionId: session.sessionId ?? null,
	}));
}

export function reservationViews(
	reservations: Reservation[],
): ReservationView[] {
	return reservations
		.filter(
			(item): item is Reservation & { state: "active" | "uncertain" } =>
				item.state !== "released",
		)
		.map((item) => ({
			projectId: item.projectId,
			planId: item.planId,
			phaseId: item.phaseId,
			owner: item.owner,
			state: item.state,
			files: item.files,
			category: item.category,
			uncertainSince: item.uncertainSince,
		}));
}

/**
 * Host reports name a plan by its title and a phase by its number; the snapshot knows both.
 * A report that matches nothing keeps what it said, so it still counts for its plan.
 */
export function alignSessions(
	reports: SessionReport[],
	snapshots: PlanningSnapshot[],
): SessionReport[] {
	return reports.map((report) => {
		const snapshot = snapshots.find(
			(item) => item.projectId === report.projectId,
		);
		if (!snapshot || report.planId === null) return report;
		const plan =
			snapshot.plans.find((item) => item.id === report.planId) ??
			snapshot.plans.find((item) => item.title === report.planId);
		if (!plan) return report;
		const phase =
			report.phaseId === null
				? undefined
				: (plan.phases.find((item) => item.id === report.phaseId) ??
					plan.phases.find(
						(item) => String(item.number ?? "") === report.phaseId,
					));
		return { ...report, planId: plan.id, phaseId: phase?.id ?? report.phaseId };
	});
}
