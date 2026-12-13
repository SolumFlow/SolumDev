import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	DEFAULT_PLANNER_CONFIG,
	plannerPaths,
} from "../../../planner/config/planner-config";
import demo from "../../../planner/contract/example-snapshots/demo-001.json";
import type { PlannerHandle } from "../../../planner/coordinator/start-planner";
import {
	createSimulatedPlanner,
	type SimulatedPlanner,
} from "../../../planner/simulation/simulated-planner";
import { pendingCommands } from "../../../planner/store/command-inbox";
import type { HostServiceContext } from "../../../types";
import { plannerRouter } from "./planner";

// The router reads the real clock, so the planner under test starts on it.
const START = Date.now();
const root = mkdtempSync(join(tmpdir(), "planner-router-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;

async function hostWithPlanner(
	mode: "simulation" | "read-only" = "simulation",
	setMode: PlannerHandle["setMode"] = async () => ({ refused: "simulation" }),
) {
	n += 1;
	const sim = await createSimulatedPlanner({
		dbPath: join(root, `case-${n}`, "planner-sim.db"),
		start: START,
		mode,
	});
	sim.reader.set(
		"sim-crm-test",
		{
			...structuredClone(demo),
			projectId: "sim-crm-test",
			pullRequests: [
				{
					number: 7,
					headSha: "7".repeat(40),
					testedBaseSha: null,
					runId: null,
					attempt: null,
					state: "waiting-server-queue",
					stateSince: new Date(START - 120 * 60_000).toISOString(),
				},
			],
		},
		{ restamp: true },
	);
	await sim.coordinator.requestRound();
	await sim.coordinator.requestRound();
	const handle: PlannerHandle = {
		mode,
		paths: plannerPaths(join(root, `case-${n}`), {}),
		config: { ...DEFAULT_PLANNER_CONFIG, mode },
		db: sim.db,
		coordinator: sim.coordinator,
		holder: "simulation",
		projectIds: ["sim-crm-test"],
		hostProjects: { "sim-crm-test": "host-project-1" },
		problem: null,
		ready: Promise.resolve(),
		setMode,
		stop: () => sim.close(),
	};
	const broadcasts: string[] = [];
	const ctx = {
		isAuthenticated: true,
		organizationId: "org",
		planner: handle,
		eventBus: {
			broadcastPlannerChanged: (m: { projectId: string }) =>
				broadcasts.push(m.projectId),
		},
	} as unknown as HostServiceContext;
	return { sim, caller: plannerRouter.createCaller(ctx), broadcasts };
}

const close = (sim: SimulatedPlanner) => sim.close();

describe("planner router", () => {
	test("the board comes from the database the coordinator filled", async () => {
		const { sim, caller } = await hostWithPlanner();
		const board = await caller.board();
		expect([
			board.mode,
			board.simulation,
			board.schema?.fit,
			board.coordinator?.thisHost,
		]).toEqual(["simulation", true, "ok", true]);
		const f3 = board.phases.find((phase) => phase.key === "sim-crm-test/P/F3");
		expect(f3?.reason.code).toBe("running");
		expect(f3?.previous?.decision).toBe("start");
		expect(
			board.notifications.map((x) => [x.kind, x.params.waitedMinutes]),
		).toEqual([["check-stuck", 120]]);
		expect(board.rounds.slots).toMatchObject({ most: 5 });
		expect(board.hostProjects).toEqual({ "sim-crm-test": "host-project-1" });
		await close(sim);
	});

	test("a choice for a project that is not this host's planner project is refused", async () => {
		const { sim, caller } = await hostWithPlanner();
		await expect(
			caller.command({
				dedupeKey: "dedupe-crm-1",
				command: { kind: "plan-pause", planKey: "crm-test/P" },
			}),
		).rejects.toThrow("not a planner project of this host");
		expect(pendingCommands(sim.db)).toEqual([]);
		await close(sim);
	});

	test("the same key twice adds one choice and reports the duplicate", async () => {
		const { sim, caller, broadcasts } = await hostWithPlanner();
		const input = {
			dedupeKey: "dedupe-pause-1",
			command: { kind: "plan-pause" as const, planKey: "sim-crm-test/P" },
		};
		const first = await caller.command(input);
		const second = await caller.command(input);
		expect(first).toMatchObject({
			accepted: true,
			duplicate: false,
			coordinatorRunning: true,
		});
		expect(second).toMatchObject({ accepted: true, duplicate: true });
		expect(first.accepted && second.accepted && first.id === second.id).toBe(
			true,
		);
		expect(broadcasts).toEqual(["sim-crm-test", "sim-crm-test"]);
		await close(sim);
	});

	test("the emergency stop is only taken with its confirmation, and not through the general choice", async () => {
		const { sim, caller } = await hostWithPlanner();
		await expect(
			caller.command({
				dedupeKey: "dedupe-stop-1",
				command: { kind: "emergency-stop-on" },
			}),
		).rejects.toThrow();
		await expect(
			caller.emergencyStop({
				dedupeKey: "dedupe-stop-2",
				on: true,
				confirmed: false as unknown as true,
			}),
		).rejects.toThrow();
		expect(
			await caller.emergencyStop({
				dedupeKey: "dedupe-stop-3",
				on: true,
				confirmed: true,
			}),
		).toMatchObject({ accepted: true });
		await sim.coordinator.requestRound();
		expect((await caller.board()).controls.emergencyStop).toBe(true);
		await close(sim);
	});

	test("the board sends the open phases and counts the finished ones", async () => {
		const { sim, caller } = await hostWithPlanner();
		const finished = structuredClone(demo);
		const first = finished.plans[0]?.phases[0];
		if (first) first.status = "Done";
		sim.reader.set(
			"sim-crm-test",
			{ ...finished, projectId: "sim-crm-test" },
			{ restamp: true },
		);
		await sim.coordinator.requestRound();
		const board = await caller.board();
		expect(board.phases.some((phase) => phase.group === "done")).toBe(false);
		expect([board.finished, board.phases.length]).toEqual([1, 2]);
		expect(
			board.phases.every((phase) => (phase.about?.phaseNumber ?? 0) > 0),
		).toBe(true);
		await close(sim);
	});

	test("a change of mode tells the app only when the mode changed", async () => {
		const asked: string[] = [];
		const { sim, caller, broadcasts } = await hostWithPlanner(
			"read-only",
			async (mode) => {
				asked.push(mode);
				return mode === "off"
					? { changed: true, mode }
					: { changed: false, mode };
			},
		);
		expect(await caller.setMode({ mode: "read-only" })).toEqual({
			changed: false,
			mode: "read-only",
		});
		expect(broadcasts).toEqual([]);
		expect(await caller.setMode({ mode: "off" })).toEqual({
			changed: true,
			mode: "off",
		});
		expect(asked).toEqual(["read-only", "off"]);
		expect(broadcasts).toEqual(["sim-crm-test"]);
		await close(sim);
	});

	test("the app cannot ask for the simulation, and a host without a planner says so", async () => {
		const { sim, caller } = await hostWithPlanner();
		await expect(
			caller.setMode({ mode: "simulation" as "off" }),
		).rejects.toThrow();
		expect(await caller.setMode({ mode: "off" })).toEqual({
			refused: "simulation",
		});
		await close(sim);
		const bare = plannerRouter.createCaller({
			isAuthenticated: true,
			organizationId: "org",
		} as unknown as HostServiceContext);
		expect(await bare.setMode({ mode: "read-only" })).toEqual({
			refused: "no-planner",
		});
	});

	test("a host whose planner is off answers so instead of failing", async () => {
		const ctx = {
			isAuthenticated: true,
			organizationId: "org",
		} as unknown as HostServiceContext;
		const caller = plannerRouter.createCaller(ctx);
		expect((await caller.board()).mode).toBe("off");
		expect(
			await caller.command({
				dedupeKey: "dedupe-off-1",
				command: { kind: "reassess" },
			}),
		).toEqual({ accepted: false, reason: "planner-off" });
	});
});
