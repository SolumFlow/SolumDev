import {
	DEFAULT_PLANNER_CONFIG,
	type PlannerConfig,
} from "../config/planner-config";
import {
	type CoordinatorDeps,
	PlannerCoordinator,
	type RoundHook,
} from "../coordinator/coordinator";
import type { MachineReading } from "../coordinator/round-inputs";
import type { WeeklyUsage } from "../decide/capacity-from-weekly-usage";
import type { SessionReport } from "../decide/live-sessions";
import { LocalTestExecutor } from "../executor/local-test-executor";
import { monitorHook } from "../monitor/monitor-round";
import { FixtureProjectReader } from "../sources/fixture-project-reader";
import { openBunPlannerDatabase } from "../store/open-bun-planner-database";
import type { PlannerDatabase } from "../store/planner-database";
import { migratePlannerDatabase } from "../store/planner-migrations";

/** A wall clock and a monotonic clock that tests move by hand; `sleep` moves only the wall. */
export class TestClock {
	private wall: number;
	private mono = 0;

	constructor(start: number) {
		this.wall = start;
	}

	now = (): number => this.wall;
	monotonicNow = (): number => this.mono;

	advance(ms: number): void {
		this.wall += ms;
		this.mono += ms;
	}

	set(at: number): void {
		this.advance(at - this.wall);
	}

	sleep(ms: number): void {
		this.wall += ms;
	}
}

export interface SimulatedPlannerOptions {
	dbPath: string;
	start: number;
	holder?: string;
	config?: Partial<PlannerConfig>;
	mode?: "read-only" | "simulation";
	clock?: TestClock;
	hooks?: RoundHook[];
	leaseTtlMs?: number;
}

export interface SimulatedPlanner {
	db: PlannerDatabase;
	clock: TestClock;
	reader: FixtureProjectReader;
	executor: LocalTestExecutor;
	coordinator: PlannerCoordinator;
	usage: WeeklyUsage | null;
	machine: MachineReading | null;
	hostSessions: SessionReport[];
	changed: string[][];
	close(): Promise<void>;
}

/**
 * The planner as the host runs it, on a temporary database, the fixture reader and the local
 * test executor. Nothing in it can start real work.
 */
export async function createSimulatedPlanner(
	options: SimulatedPlannerOptions,
): Promise<SimulatedPlanner> {
	const clock = options.clock ?? new TestClock(options.start);
	const db = await openBunPlannerDatabase(options.dbPath);
	migratePlannerDatabase(db, clock.now());
	const config: PlannerConfig = {
		...DEFAULT_PLANNER_CONFIG,
		mode: options.mode ?? "simulation",
		...options.config,
	};
	const reader = new FixtureProjectReader(config.snapshotMaxAgeMs);
	const executor = new LocalTestExecutor(db, clock.now);
	const sim: SimulatedPlanner = {
		db,
		clock,
		reader,
		executor,
		usage: { percent: 10, fetchedAt: clock.now(), account: "simulation" },
		machine: {
			freeMemoryPercent: 50,
			load15: 1,
			cores: 10,
			measuredAt: clock.now(),
		},
		hostSessions: [],
		changed: [],
		coordinator: undefined as unknown as PlannerCoordinator,
		close: async () => {
			await sim.coordinator.stop();
			db.close();
		},
	};
	const deps: CoordinatorDeps = {
		db,
		mode: config.mode === "read-only" ? "read-only" : "simulation",
		me: {
			holder: options.holder ?? "simulation",
			pid: process.pid,
			organizationId: "simulation",
			mode: config.mode,
		},
		config,
		reader,
		projectIds: async () => reader.projectIds(),
		sessions: async () => sim.hostSessions,
		weeklyUsage: async () => sim.usage,
		machine: async () => sim.machine,
		executor: config.mode === "read-only" ? null : executor,
		clock,
		leaseTtlMs: options.leaseTtlMs,
		hooks: options.hooks ?? [monitorHook(config)],
		onChanged: (projects) => sim.changed.push(projects),
	};
	sim.coordinator = new PlannerCoordinator(deps);
	return sim;
}
