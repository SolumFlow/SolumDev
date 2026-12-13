import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_PLANNER_CONFIG } from "../config/planner-config";
import {
	createSimulatedPlanner,
	type SimulatedPlanner,
} from "../simulation/simulated-planner";
import { acquireLease, releaseLease } from "../store/coordinator-lease";
import { readPlannerBoard } from "./read-planner-board";

const START = 1_800_000_000_000;
const MINUTE = 60_000;
const root = mkdtempSync(join(tmpdir(), "planner-board-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const boardOf = (sim: SimulatedPlanner) =>
	readPlannerBoard(
		{
			mode: "read-only",
			problem: null,
			config: { ...DEFAULT_PLANNER_CONFIG, mode: "read-only" },
			db: sim.db,
			holder: "simulation",
			projectIds: [],
			hostProjects: {},
			watchdog: null,
		},
		sim.clock.now(),
	);

test("the order is fresh only after a round of the coordinator that runs now, and not for long", async () => {
	const sim = await createSimulatedPlanner({
		dbPath: join(root, "planner.db"),
		start: START,
		mode: "read-only",
	});
	await sim.coordinator.requestRound();
	expect(boardOf(sim).rounds.fresh).toBe(true);

	for (let minute = 0; minute < 11; minute += 1) {
		sim.clock.advance(MINUTE);
		sim.coordinator.beat();
	}
	const long = boardOf(sim);
	expect([long.coordinator?.running, long.rounds.fresh]).toEqual([true, false]);

	await sim.coordinator.requestRound();
	expect(boardOf(sim).rounds.fresh).toBe(true);

	const generation = sim.coordinator.currentGeneration as number;
	releaseLease(sim.db, "simulation", generation);
	acquireLease(
		sim.db,
		{
			holder: "simulation",
			pid: process.pid,
			organizationId: "simulation",
			mode: "read-only",
		},
		sim.clock.now(),
	);
	const takenOver = boardOf(sim);
	expect([takenOver.coordinator?.running, takenOver.rounds.fresh]).toEqual([
		true,
		false,
	]);
	sim.db.close();
});
