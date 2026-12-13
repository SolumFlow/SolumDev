import demo from "../contract/example-snapshots/demo-001.json";
import type { FixtureProjectReader } from "../sources/fixture-project-reader";

/** Simulation projects carry this prefix, so a choice in the simulation never names a real project. */
export const SIMULATION_PREFIX = "sim-";

export const LIVE_DEMO_PROJECTS = ["sim-crm-test", "sim-verouderd"] as const;

/**
 * What the dev app shows with PLANNER_MODE=simulation: demo-001 measured at every read, and a
 * copy whose measurement stays old, so the board shows its warning.
 */
export function loadLiveDemo(reader: FixtureProjectReader): void {
	reader.set(
		"sim-crm-test",
		{
			...structuredClone(demo),
			projectId: "sim-crm-test",
			plans: demo.plans.map((plan) => ({
				...structuredClone(plan),
				title: "Search in the inbox",
			})),
		},
		{ restamp: true },
	);
	reader.set("sim-verouderd", {
		...structuredClone(demo),
		projectId: "sim-verouderd",
		snapshotId: "demo-001-oud",
		plans: [
			{
				id: "Q",
				title: "Reminders in the agenda",
				status: "In Progress",
				phases: [
					{
						id: "G1",
						status: "Todo",
						dependsOn: [],
						files: ["agenda.ts"],
						pr: null,
						work: "none",
					},
				],
			},
		],
		legacy: { candidate: "G1", reason: "next_phase" },
	});
}

export function isSimulationKey(key: string): boolean {
	return key.startsWith(SIMULATION_PREFIX);
}
