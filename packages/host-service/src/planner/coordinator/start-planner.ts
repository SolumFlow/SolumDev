import { hostname } from "node:os";
import type { HostDb } from "../../db";
import type { TerminalAgentStore } from "../../terminal-agents/store";
import { watchPlannerChanges } from "../board/watch-planner-changes";
import {
	loadPlannerConfig,
	type PlannerConfig,
	type PlannerMode,
	type PlannerPaths,
	pinnedMode,
	plannerPaths,
	writePlannerMode,
} from "../config/planner-config";
import { LocalTestExecutor } from "../executor/local-test-executor";
import { monitorHook } from "../monitor/monitor-round";
import { LIVE_DEMO_PROJECTS, loadLiveDemo } from "../simulation/live-demo";
import { CommandProjectReader } from "../sources/command-project-reader";
import { FixtureProjectReader } from "../sources/fixture-project-reader";
import {
	hostProjectIdsOf,
	hostProjectOf,
	hostSessionReports,
} from "../sources/host-session-reports";
import { readMachine } from "../sources/read-machine";
import { PRODUCER_COMMANDS } from "../sources/trusted-producers";
import { readLease } from "../store/coordinator-lease";
import { openNodePlannerDatabase } from "../store/open-node-planner-database";
import type { PlannerDatabase } from "../store/planner-database";
import { migratePlannerDatabase } from "../store/planner-migrations";
import { PlannerCoordinator, type RoundHook } from "./coordinator";

/** The modes the app may choose between; the simulation is set in planner.json or the environment. */
export type SwitchableMode = "off" | "read-only";

export type SetModeAnswer =
	| { changed: boolean; mode: PlannerMode }
	| { refused: "pinned-by-environment" | "simulation" | "config-unreadable" };

export interface PlannerHandle {
	mode: PlannerMode;
	paths: PlannerPaths;
	config: PlannerConfig | null;
	db: PlannerDatabase | null;
	coordinator: PlannerCoordinator | null;
	holder: string;
	/** Simulation projects, or the linked projects read-only reads. */
	projectIds: readonly string[];
	/** The host project behind each linked project; empty in the simulation. */
	hostProjects: Readonly<Record<string, string>>;
	problem: string | null;
	ready: Promise<void>;
	/** Writes the mode to planner.json and starts or stops the coordinator; no restart. */
	setMode(mode: SwitchableMode): Promise<SetModeAnswer>;
	stop(): Promise<void>;
}

export interface StartPlannerOptions {
	hostDb: HostDb;
	terminalAgentStore: Pick<TerminalAgentStore, "getChatOrTerminalAgent">;
	organizationId: string;
	appHomeDir: string;
	env?: Record<string, string | undefined>;
	onChanged?: (projectIds: string[]) => void;
	/** True while an app listens; another host's writes are then looked for. */
	hasListeners?: () => boolean;
	hooks?: (db: PlannerDatabase, config: PlannerConfig) => RoundHook[];
	log?: (message: string, detail?: unknown) => void;
}

/**
 * Starts the planner beside the host's other background work. `off`, the default, opens
 * nothing. `simulation` runs only on planner-sim.db with the fixture reader and refuses real
 * projects. `read-only` reads linked projects and never hands anything out. Nothing is
 * installed or activated outside this process.
 */
export function startPlanner(options: StartPlannerOptions): PlannerHandle {
	const paths = plannerPaths(options.appHomeDir, options.env);
	const holder = `${hostname()}:${process.pid}:${options.organizationId}`;
	const handle: PlannerHandle = {
		mode: "off",
		paths,
		config: null,
		db: null,
		coordinator: null,
		holder,
		projectIds: [],
		hostProjects: {},
		problem: null,
		ready: Promise.resolve(),
		setMode: (mode) => {
			const answer = handle.ready.then(async (): Promise<SetModeAnswer> => {
				if (pinnedMode(options.env))
					return { refused: "pinned-by-environment" };
				if (handle.mode === "simulation") return { refused: "simulation" };
				if (handle.mode === mode) return { changed: false, mode };
				if (!(await writePlannerMode(paths, mode))) {
					return { refused: "config-unreadable" };
				}
				await close();
				await open();
				return { changed: true, mode: handle.mode };
			});
			handle.ready = answer.then(
				() => undefined,
				() => undefined,
			);
			return answer;
		},
		stop: async () => {
			await handle.ready;
			await close();
		},
	};
	let stopWatching = () => {};
	let stopReading = () => {};
	const close = async () => {
		stopWatching();
		stopWatching = () => {};
		stopReading();
		stopReading = () => {};
		await handle.coordinator?.stop();
		handle.coordinator = null;
		handle.db?.close();
		handle.db = null;
		handle.projectIds = [];
		handle.hostProjects = {};
	};
	const open = () =>
		start().catch((error) => {
			handle.problem = (error as Error).message ?? "planner-start-failed";
			options.log?.("planner failed to start", error);
		});
	const start = async () => {
		const { config, problem } = await loadPlannerConfig(paths, options.env);
		handle.config = config;
		handle.mode = config.mode;
		handle.problem = problem;
		if (config.mode === "off") return;
		const simulation = config.mode === "simulation";
		const db = await openNodePlannerDatabase(
			simulation ? paths.simDb : paths.db,
		);
		handle.db = db;
		migratePlannerDatabase(db, Date.now());
		const linked = Object.keys(PRODUCER_COMMANDS).filter(
			(projectId) => hostProjectOf(options.hostDb, projectId) !== null,
		);
		handle.projectIds = simulation ? LIVE_DEMO_PROJECTS : linked;
		handle.hostProjects = simulation
			? {}
			: hostProjectIdsOf(options.hostDb, linked);
		const fixtures = new FixtureProjectReader(config.snapshotMaxAgeMs);
		if (simulation) loadLiveDemo(fixtures);
		const command = simulation
			? null
			: new CommandProjectReader({
					plannerDir: paths.dir,
					commands: PRODUCER_COMMANDS,
					repoPathOf: (projectId) =>
						hostProjectOf(options.hostDb, projectId)?.repoPath ?? null,
					maxAgeMs: config.snapshotMaxAgeMs,
				});
		const reader = command ?? fixtures;
		stopReading = () => command?.stop();
		handle.coordinator = new PlannerCoordinator({
			db,
			mode: simulation ? "simulation" : "read-only",
			me: {
				holder,
				pid: process.pid,
				organizationId: options.organizationId,
				mode: config.mode,
			},
			holderIsGone: (current) =>
				current.holder.startsWith(`${hostname()}:`) &&
				current.pid !== process.pid &&
				!processIsAlive(current.pid),
			config,
			reader,
			projectIds: async () => [...handle.projectIds],
			sessions: simulation
				? async () => []
				: () =>
						hostSessionReports({
							hostDb: options.hostDb,
							store: options.terminalAgentStore,
							projectIds: [...handle.projectIds],
						}),
			weeklyUsage: simulation
				? async () => ({
						percent: 40,
						fetchedAt: Date.now(),
						account: "simulation",
					})
				: async () => null,
			machine: simulation
				? async () => ({
						freeMemoryPercent: 50,
						load15: 1,
						cores: 10,
						measuredAt: Date.now(),
					})
				: () => readMachine(Date.now()),
			executor: simulation ? new LocalTestExecutor(db, Date.now) : null,
			onChanged: options.onChanged,
			hooks: [monitorHook(config), ...(options.hooks?.(db, config) ?? [])],
			log: options.log,
		});
		handle.coordinator.start();
		stopWatching = watchPlannerChanges({
			db: () => handle.db,
			hasListeners: options.hasListeners ?? (() => false),
			isHolder: () => readLease(db)?.holder === holder,
			onChange: () => options.onChanged?.([...handle.projectIds]),
		});
	};
	handle.ready = open();
	return handle;
}

function processIsAlive(pid: number): boolean {
	if (!Number.isInteger(pid) || pid <= 0) return true;
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return (error as NodeJS.ErrnoException).code !== "ESRCH";
	}
}
