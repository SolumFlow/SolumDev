import { existsSync } from "node:fs";
import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import { plannerPaths } from "../config/planner-config";
import { openBunPlannerDatabase } from "../store/open-bun-planner-database";
import type { PlannerDatabase } from "../store/planner-database";
import {
	INITIAL_WATCHDOG_STATE,
	readLeaseForWatchdog,
	WATCHDOG_INTERVAL_MS,
	type WatchdogState,
	watchdogStep,
	writeWatchdogAlarm,
} from "./external-watchdog";

const paths = plannerPaths(resolveAppHomeDir(), process.env);
const simulation =
	process.argv.includes("--simulation") ||
	process.env.PLANNER_MODE === "simulation";
const dbPath = simulation ? paths.simDb : paths.db;
let state: WatchdogState = INITIAL_WATCHDOG_STATE;
let db: PlannerDatabase | null = null;

const stamp = () => new Date().toLocaleTimeString();

async function round(): Promise<void> {
	if (!db && existsSync(dbPath))
		db = await openBunPlannerDatabase(dbPath, { readonly: true });
	let lease = null;
	try {
		lease = db ? readLeaseForWatchdog(db) : null;
	} catch (error) {
		console.log(
			`${stamp()} could not read ${dbPath}: ${(error as Error).message}`,
		);
	}
	const step = watchdogStep(state, lease, Date.now());
	state = step.state;
	console.log(
		`${stamp()} ${step.event}${state.missed ? ` (missed ${state.missed})` : ""}`,
	);
	if (step.event === "alarm" || step.event === "recovered") {
		await writeWatchdogAlarm(paths.alarmFile, {
			state: step.event,
			since: state.alarmSince,
			missedRounds: state.missed,
			lastHeartbeatAt: state.lastHeartbeatAt,
			holder: lease?.holder ?? null,
			writtenAt: Date.now(),
		});
		if (step.event === "alarm") {
			console.log(
				`${stamp()} ALARM: the planner missed ${state.missed} rounds; written to ${paths.alarmFile}`,
			);
		}
	}
}

console.log(
	`planner watchdog reads ${dbPath} every ${WATCHDOG_INTERVAL_MS / 60_000} minutes; alarm file ${paths.alarmFile}`,
);
await round();
setInterval(() => void round(), WATCHDOG_INTERVAL_MS);
