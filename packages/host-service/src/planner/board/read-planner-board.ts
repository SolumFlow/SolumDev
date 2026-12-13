import { readFile } from "node:fs/promises";
import type { PlannerConfig, PlannerMode } from "../config/planner-config";
import type { CapacityVerdict } from "../decide/capacity-from-weekly-usage";
import type {
	DecisionSubject,
	MachineVerdict,
	PhaseDecision,
	SlotSummary,
} from "../decide/decide-phases";
import type { WatchdogAlarm } from "../monitor/external-watchdog";
import { pendingCommands, readControls } from "../store/command-inbox";
import { readLease } from "../store/coordinator-lease";
import {
	lastRounds,
	readDecisions,
	readProjectStatuses,
} from "../store/decisions-store";
import { readIncidents } from "../store/incidents";
import { listNotifications } from "../store/outbox";
import type { PlannerDatabase } from "../store/planner-database";
import {
	PLANNER_SCHEMA_VERSION,
	readSchemaVersion,
	schemaFit,
} from "../store/planner-migrations";
import { readChecks } from "../store/pull-request-checks";
import { liveReservations } from "../store/reservations";

type BoardDecision = Pick<
	PhaseDecision,
	| "key"
	| "projectId"
	| "planId"
	| "phaseId"
	| "decision"
	| "reason"
	| "wouldBe"
	| "source"
	| "measuredAt"
	| "owner"
	| "nextAction"
	| "nextCheckAt"
	| "group"
	| "order"
	| "category"
	| "about"
	| "filesUnchecked"
>;

const pickDecision = (
	decision: PhaseDecision,
): Omit<BoardDecision, "about" | "filesUnchecked"> & {
	about: DecisionSubject | null;
	filesUnchecked: boolean;
} => ({
	key: decision.key,
	projectId: decision.projectId,
	planId: decision.planId,
	phaseId: decision.phaseId,
	decision: decision.decision,
	reason: decision.reason,
	wouldBe: decision.wouldBe,
	source: decision.source,
	measuredAt: decision.measuredAt,
	owner: decision.owner,
	nextAction: decision.nextAction,
	nextCheckAt: decision.nextCheckAt,
	group: decision.group,
	order: decision.order,
	category: decision.category,
	about: decision.about ?? null,
	filesUnchecked: decision.filesUnchecked ?? false,
});

export async function readWatchdogAlarm(
	path: string,
): Promise<WatchdogAlarm | null> {
	try {
		const parsed = JSON.parse(await readFile(path, "utf8")) as WatchdogAlarm;
		return parsed.state === "alarm" || parsed.state === "recovered"
			? parsed
			: null;
	} catch {
		return null;
	}
}

export interface BoardSource {
	mode: PlannerMode;
	problem: string | null;
	config: PlannerConfig | null;
	db: PlannerDatabase | null;
	holder: string;
	projectIds: readonly string[];
	hostProjects: Readonly<Record<string, string>>;
	watchdog: WatchdogAlarm | null;
}

const orderGoesOldAfterMs = (config: PlannerConfig | null) =>
	config ? Math.max(config.snapshotMaxAgeMs, 3 * config.checkIntervalMs) : 0;

/**
 * Everything the board shows, read from planner.db. Reasons travel as codes with parameters;
 * free text from a project (an error signature) stays in its own field and is data.
 * Synchronous: a change of mode closes the database between two awaits.
 */
export function readPlannerBoard(source: BoardSource, now: number) {
	const base = {
		available: true as const,
		mode: source.mode,
		simulation: source.mode === "simulation",
		problem: source.problem,
		projectIds: [...source.projectIds],
		hostProjects: { ...source.hostProjects },
		watchdog: source.watchdog,
		readAt: now,
	};
	const db = source.db;
	if (!db) {
		return {
			...base,
			schema: null,
			coordinator: null,
			rounds: {
				lastAt: null,
				lastOkAt: null,
				fresh: false,
				slots: null,
				capacity: null,
				machine: null,
			},
			controls: {
				emergencyStop: false,
				newStartsPaused: false,
				pausedPlans: [] as string[],
				priorities: [] as { key: string; rank: number }[],
			},
			pendingCommands: 0,
			projects: [],
			phases: [],
			finished: 0,
			reservations: [],
			incidents: [],
			checks: [],
			notifications: [],
		};
	}
	const found = readSchemaVersion(db);
	const lease = readLease(db);
	const { last, lastOk } = lastRounds(db);
	const summary = (lastOk?.summary ?? null) as {
		slots?: SlotSummary;
		capacity?: CapacityVerdict;
		machine?: MachineVerdict;
	} | null;
	const controls = readControls(db);
	const running = lease !== null && lease.expiresAt > now;
	const okAt = lastOk?.finishedAt ?? null;
	const decidedByThisCoordinator =
		running && okAt !== null && lastOk?.generation === lease?.generation;
	const decisions = readDecisions(db);
	const open = decisions.filter((stored) => stored.current.group !== "done");
	return {
		...base,
		schema: { found, expected: PLANNER_SCHEMA_VERSION, fit: schemaFit(found) },
		coordinator: lease
			? {
					running,
					thisHost: lease.holder === source.holder,
					holder: lease.holder,
					mode: lease.mode,
					generation: lease.generation,
					heartbeatAt: lease.heartbeatAt,
					expiresAt: lease.expiresAt,
				}
			: null,
		rounds: {
			lastAt: last?.finishedAt ?? last?.startedAt ?? null,
			lastOkAt: okAt,
			fresh:
				decidedByThisCoordinator &&
				now - (okAt ?? 0) <= orderGoesOldAfterMs(source.config),
			slots: summary?.slots ?? null,
			capacity: summary?.capacity ?? null,
			machine: summary?.machine ?? null,
		},
		controls: {
			emergencyStop: controls.emergencyStop,
			newStartsPaused: controls.newStartsPaused,
			pausedPlans: [...controls.pausedPlans],
			priorities: [...controls.priority.entries()].map(([key, rank]) => ({
				key,
				rank,
			})),
		},
		pendingCommands: pendingCommands(db).length,
		projects: readProjectStatuses(db),
		/** A project has far more finished phases than open ones; the board counts those. */
		finished: decisions.length - open.length,
		phases: open.map((stored) => ({
			...pickDecision(stored.current),
			previous: stored.previous
				? { decision: stored.previous.decision, reason: stored.previous.reason }
				: null,
			decidedAt: stored.decidedAt,
			changedAt: stored.changedAt,
		})),
		reservations: liveReservations(db).map((item) => ({
			key: item.key,
			owner: item.owner,
			state: item.state,
			assignmentId: item.assignmentId,
			createdAt: item.createdAt,
		})),
		incidents: readIncidents(db).map((incident) => ({
			id: incident.id,
			projectId: incident.projectId,
			state: incident.state,
			failingStep: incident.failingStep,
			numbers: incident.numbers,
			cause: incident.cause,
			occurrence: incident.occurrence,
			openedAt: incident.openedAt,
			resolvedAt: incident.resolvedAt,
			diagnosis: incident.diagnosisAssignmentId
				? "started"
				: (incident.diagnosisNote ?? "none"),
			data: { errorSignature: incident.errorSignature },
		})),
		checks: readChecks(db, now).map((check) => ({
			projectId: check.projectId,
			number: check.number,
			verdict: check.verdict,
			verdictSince: check.verdictSince,
			waitedMs: check.waitedMs,
			headSha: check.headSha,
			testedBaseSha: check.testedBaseSha,
			data: {
				failingStep: check.failingStep,
				errorSignature: check.errorSignature,
			},
		})),
		notifications: listNotifications(db, 50),
	};
}

export type PlannerBoard = ReturnType<typeof readPlannerBoard>;
