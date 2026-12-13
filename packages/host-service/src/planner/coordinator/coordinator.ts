import type { PlannerConfig } from "../config/planner-config";
import type {
	ParseSnapshotResult,
	PlanningSnapshot,
} from "../contract/parse-planning-snapshot";
import {
	capacityFromWeeklyUsage,
	type WeeklyUsage,
} from "../decide/capacity-from-weekly-usage";
import {
	compareWithLegacy,
	type LegacyComparison,
} from "../decide/compare-with-legacy";
import {
	type DecideInput,
	type DecideOutput,
	decidePhases,
	type ProjectInput,
} from "../decide/decide-phases";
import {
	liveSessions,
	phaseKeyOf,
	type SessionReport,
} from "../decide/live-sessions";
import type { Executor } from "../executor/executor";
import {
	applyCommand,
	emergencyStopRequested,
	pendingCommands,
	readControls,
} from "../store/command-inbox";
import {
	acquireLease,
	HEARTBEAT_INTERVAL_MS,
	heartbeat,
	LEASE_TTL_MS,
	type LeaseHolder,
	LeaseLostError,
	type LeaseRow,
	readLease,
	releaseLease,
	withLease,
} from "../store/coordinator-lease";
import {
	finishRound,
	knownPhasesOf,
	startRound,
	storeDecisions,
	storeProjectStatus,
} from "../store/decisions-store";
import { isBusyError, type PlannerDatabase } from "../store/planner-database";
import {
	PLANNER_SCHEMA_VERSION,
	readSchemaVersion,
} from "../store/planner-migrations";
import { liveReservations } from "../store/reservations";
import {
	checkExecutor,
	reconcileReservations,
	registerAgain,
} from "./reconcile-reservations";
import {
	type ReserveOutcome,
	reserveAndRegister,
} from "./reserve-and-register";
import {
	alignSessions,
	type MachineReading,
	machineVerdict,
	reservationViews,
	sessionsFromSnapshot,
} from "./round-inputs";

export interface PlannerClock {
	now(): number;
	monotonicNow(): number;
}

const systemClock: PlannerClock = {
	now: () => Date.now(),
	monotonicNow: () => performance.now(),
};

/** What a round may also do with the snapshots it read; monitoring plugs in here. */
export interface RoundHook {
	run(args: {
		db: PlannerDatabase;
		now: number;
		snapshots: PlanningSnapshot[];
		inLease: <T>(fn: () => T) => T;
		executor: Executor | null;
		emergencyStop: boolean;
	}): Promise<{ changedProjects: string[] }>;
}

export interface CoordinatorDeps {
	db: PlannerDatabase;
	mode: "read-only" | "simulation";
	me: LeaseHolder;
	config: PlannerConfig;
	reader: {
		read(projectId: string, now: number): Promise<ParseSnapshotResult>;
	};
	projectIds: () => Promise<string[]>;
	sessions: () => Promise<SessionReport[]>;
	weeklyUsage: () => Promise<WeeklyUsage | null>;
	machine: () => Promise<MachineReading | null>;
	/** Null in read-only: the coordinator then never hands anything out. */
	executor: Executor | null;
	clock?: PlannerClock;
	leaseTtlMs?: number;
	/** Lets a restarted host take over at once when the old holder's process is gone. */
	holderIsGone?: (current: LeaseRow) => boolean;
	onChanged?: (projectIds: string[]) => void;
	hooks?: RoundHook[];
	log?: (message: string, detail?: unknown) => void;
}

export interface RoundOutcome {
	held: boolean;
	generation: number | null;
	decided: DecideOutput | null;
	reserved: ReserveOutcome[];
	comparisons: LegacyComparison[];
	error: string | null;
}

export class PlannerCoordinator {
	private generation: number | null = null;
	private running: Promise<RoundOutcome> | null = null;
	private again = false;
	private stopped = false;
	private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
	private roundTimer: ReturnType<typeof setInterval> | null = null;
	private lastWall: number | null = null;
	private lastMono: number | null = null;
	private readonly clock: PlannerClock;
	private readonly ttl: number;

	constructor(private readonly deps: CoordinatorDeps) {
		this.clock = deps.clock ?? systemClock;
		this.ttl = deps.leaseTtlMs ?? LEASE_TTL_MS;
	}

	get currentGeneration(): number | null {
		return this.generation;
	}

	start(): void {
		this.stopped = false;
		this.heartbeatTimer = setInterval(() => this.beat(), HEARTBEAT_INTERVAL_MS);
		this.heartbeatTimer.unref?.();
		this.roundTimer = setInterval(
			() => void this.requestRound(),
			this.deps.config.checkIntervalMs,
		);
		this.roundTimer.unref?.();
		void this.requestRound();
	}

	async stop(): Promise<void> {
		this.stopped = true;
		if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
		if (this.roundTimer) clearInterval(this.roundTimer);
		await this.running?.catch(() => undefined);
		if (this.generation !== null) {
			try {
				releaseLease(this.deps.db, this.deps.me.holder, this.generation);
			} catch {}
		}
		this.generation = null;
	}

	/** An event only sets a flag; one round runs at a time and the next picks it up. */
	requestRound(): Promise<RoundOutcome> {
		if (this.running) {
			this.again = true;
			return this.running;
		}
		this.running = (async () => {
			let outcome: RoundOutcome;
			do {
				this.again = false;
				outcome = await this.round();
			} while (this.again && !this.stopped);
			return outcome;
		})().finally(() => {
			this.running = null;
		});
		return this.running;
	}

	beat(): boolean {
		if (this.generation === null) return false;
		try {
			const ok = heartbeat(
				this.deps.db,
				this.deps.me.holder,
				this.generation,
				this.clock.now(),
				this.ttl,
			);
			if (!ok) this.generation = null;
			return ok;
		} catch (error) {
			if (!isBusyError(error)) this.deps.log?.("heartbeat failed", error);
			return false;
		}
	}

	private sleptSinceLastRound(): boolean {
		const wall = this.clock.now();
		const mono = this.clock.monotonicNow();
		const slept =
			this.lastWall !== null &&
			this.lastMono !== null &&
			wall - this.lastWall - (mono - this.lastMono) > 60_000;
		this.lastWall = wall;
		this.lastMono = mono;
		return slept;
	}

	private ensureLease(): number | null {
		const { db, me } = this.deps;
		const found = readSchemaVersion(db);
		if (found !== PLANNER_SCHEMA_VERSION) {
			this.generation = null;
			return null;
		}
		if (this.sleptSinceLastRound() || this.generation !== null) {
			const lease = readLease(db);
			if (
				!lease ||
				lease.holder !== me.holder ||
				lease.generation !== this.generation
			) {
				this.generation = null;
			}
		}
		this.generation = acquireLease(
			db,
			me,
			this.clock.now(),
			this.ttl,
			this.deps.holderIsGone,
		);
		return this.generation;
	}

	private inLease<T>(fn: () => T): T {
		if (this.generation === null) throw new LeaseLostError(-1);
		return withLease(
			this.deps.db,
			this.deps.me.holder,
			this.generation,
			this.clock.now(),
			fn,
			this.ttl,
		);
	}

	private async round(): Promise<RoundOutcome> {
		const empty: RoundOutcome = {
			held: false,
			generation: null,
			decided: null,
			reserved: [],
			comparisons: [],
			error: null,
		};
		if (this.stopped) return empty;
		try {
			if (this.ensureLease() === null) return empty;
			return await this.roundAsHolder();
		} catch (error) {
			if (error instanceof LeaseLostError) {
				this.generation = null;
				return { ...empty, error: "lease-lost" };
			}
			if (isBusyError(error)) return { ...empty, error: "busy" };
			this.deps.log?.("planner round failed", error);
			return { ...empty, error: (error as Error).message ?? "failed" };
		}
	}

	private async roundAsHolder(): Promise<RoundOutcome> {
		const { db, config, executor } = this.deps;
		const lease = <T>(fn: () => T) => this.inLease(fn);
		const startedAt = this.clock.now();
		const roundId = lease(() => {
			for (const row of pendingCommands(db)) applyCommand(db, row, startedAt);
			return startRound(db, this.generation as number, startedAt);
		});

		const projectIds = await this.deps.projectIds();
		const reads = await Promise.all(
			projectIds.map(async (projectId) => ({
				projectId,
				result: await this.deps.reader.read(projectId, this.clock.now()),
			})),
		);
		const [hostSessions, usage, machineReading] = await Promise.all([
			this.deps.sessions(),
			this.deps.weeklyUsage(),
			this.deps.machine(),
		]);
		const now = this.clock.now();
		const nextCheckAt = now + config.checkIntervalMs;
		const snapshots: PlanningSnapshot[] = [];
		const projects: ProjectInput[] = reads.map(({ projectId, result }) => {
			if (result.ok) {
				snapshots.push(result.snapshot);
				return { projectId, snapshot: result.snapshot, problem: null };
			}
			return {
				projectId,
				snapshot: null,
				problem: result.problem,
				knownPhases: knownPhasesOf(db, projectId),
			};
		});
		const sessions = liveSessions(
			alignSessions(
				[...hostSessions, ...snapshots.flatMap(sessionsFromSnapshot)],
				snapshots,
			),
		);

		const checked = await checkExecutor(db, executor);
		const reconciled = lease(() =>
			reconcileReservations({ db, checked, sessions, now, nextCheckAt }),
		);
		const changed = new Set<string>(reconciled.changedProjects);
		if (
			executor &&
			reconciled.reregister.length > 0 &&
			!emergencyStopRequested(db)
		) {
			await registerAgain({
				db,
				executor,
				assignmentIds: reconciled.reregister,
				now: () => this.clock.now(),
				nextCheckAt,
				inLease: lease,
			});
		}

		const capacity = capacityFromWeeklyUsage(usage, config.weeklyUsage, now);
		const machine = machineVerdict(machineReading, config.machine);
		const input: DecideInput = {
			now,
			projects,
			reservations: reservationViews(liveReservations(db)),
			sessions,
			capacity,
			machine,
			limits: {
				maxOwnTotal: config.maxOwnTotal,
				maxLivePerPlan: config.maxLivePerPlan,
				uncertainTimeoutMs: config.uncertainTimeoutMs,
				checkIntervalMs: config.checkIntervalMs,
			},
			controls: readControls(db),
			unknownFilesWait: this.deps.mode !== "read-only",
		};
		const decided = decidePhases(input);
		const comparisons = snapshots
			.map((snapshot) =>
				compareWithLegacy(snapshot, decided.decisions, decided.proposals),
			)
			.filter((item): item is LegacyComparison => item !== null);

		lease(() => {
			for (const key of storeDecisions(db, decided.decisions, now)) {
				changed.add(key.split("/")[0] ?? "");
			}
			for (const project of projects) {
				const snapshot = project.snapshot;
				storeProjectStatus(
					db,
					{
						projectId: project.projectId,
						snapshotId: snapshot?.snapshotId ?? null,
						measuredAt: snapshot?.measuredAt ?? null,
						readAt: now,
						problem: project.problem,
						problems: snapshot?.problems ?? [],
						comparison:
							comparisons.find(
								(item) => item.projectId === project.projectId,
							) ?? null,
					},
					now,
				);
			}
		});

		for (const hook of this.deps.hooks ?? []) {
			const result = await hook.run({
				db,
				now,
				snapshots,
				inLease: lease,
				executor,
				emergencyStop: emergencyStopRequested(db),
			});
			for (const projectId of result.changedProjects) changed.add(projectId);
		}

		const reserved: ReserveOutcome[] = [];
		if (this.deps.mode === "simulation" && executor) {
			for (const key of decided.proposals) {
				const decision = decided.decisions.find((item) => item.key === key);
				if (!decision) continue;
				const outcome = await reserveAndRegister({
					db,
					executor,
					decision,
					round: input,
					testsPerProject: config.testsPerProject,
					now: () => this.clock.now(),
					inLease: lease,
					recheck: async () => {
						const [freshUsage, freshMachine, freshSessions] = await Promise.all(
							[
								this.deps.weeklyUsage(),
								this.deps.machine(),
								this.deps.sessions(),
							],
						);
						const live = liveSessions(
							alignSessions(
								[...freshSessions, ...snapshots.flatMap(sessionsFromSnapshot)],
								snapshots,
							),
						);
						return {
							most: Math.min(
								capacityFromWeeklyUsage(
									freshUsage,
									config.weeklyUsage,
									this.clock.now(),
								).most,
								config.maxOwnTotal,
							),
							machineBusy: machineVerdict(freshMachine, config.machine).busy,
							manualOnPhase: (phaseKey) =>
								live.some(
									(session) =>
										session.owner === "manual" &&
										session.phaseId !== null &&
										phaseKeyOf(
											session.projectId,
											session.planId,
											session.phaseId,
										) === phaseKey,
								),
						};
					},
				});
				reserved.push(outcome);
				changed.add(decision.projectId);
			}
		}

		lease(() =>
			finishRound(db, roundId, this.clock.now(), {
				proposals: decided.proposals,
				slots: decided.slots,
				capacity,
				machine,
				reserved,
			}),
		);
		if (changed.size > 0) this.deps.onChanged?.([...changed].filter(Boolean));
		return {
			held: true,
			generation: this.generation,
			decided,
			reserved,
			comparisons,
			error: null,
		};
	}
}
