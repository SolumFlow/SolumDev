import { chmod, mkdir, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { PlannerDatabase } from "../store/planner-database";
import { num, str } from "../store/planner-database";

export const WATCHDOG_INTERVAL_MS = 2 * 60_000;
export const MISSED_ROUNDS_FOR_ALARM = 3;

export interface LeaseReading {
	heartbeatAt: number;
	expiresAt: number;
	holder: string;
	mode: string;
}

export interface WatchdogState {
	lastHeartbeatAt: number | null;
	lastWallAt: number | null;
	missed: number;
	alarm: boolean;
	alarmSince: number | null;
}

export const INITIAL_WATCHDOG_STATE: WatchdogState = {
	lastHeartbeatAt: null,
	lastWallAt: null,
	missed: 0,
	alarm: false,
	alarmSince: null,
};

export type WatchdogEvent =
	| "first"
	| "ok"
	| "missed"
	| "slept"
	| "alarm"
	| "recovered"
	| "no-planner";

/**
 * One round of the watchdog. A round is missed when the heartbeat did not move since the
 * previous one. A round in which the Mac slept (its own wall clock jumped more than twice the
 * interval) does not count. A released lease means the planner stopped on purpose.
 */
export function watchdogStep(
	state: WatchdogState,
	lease: LeaseReading | null,
	wallNow: number,
	intervalMs = WATCHDOG_INTERVAL_MS,
): { state: WatchdogState; event: WatchdogEvent } {
	const slept =
		state.lastWallAt !== null && wallNow - state.lastWallAt > 2 * intervalMs;
	const base = { ...state, lastWallAt: wallNow };
	if (!lease || lease.expiresAt === 0) {
		return {
			state: {
				...base,
				lastHeartbeatAt: null,
				missed: 0,
				alarm: false,
				alarmSince: null,
			},
			event: state.alarm ? "recovered" : "no-planner",
		};
	}
	if (state.lastHeartbeatAt === null) {
		return {
			state: { ...base, lastHeartbeatAt: lease.heartbeatAt },
			event: "first",
		};
	}
	if (slept)
		return {
			state: { ...base, lastHeartbeatAt: lease.heartbeatAt },
			event: "slept",
		};
	if (lease.heartbeatAt !== state.lastHeartbeatAt) {
		return {
			state: {
				...base,
				lastHeartbeatAt: lease.heartbeatAt,
				missed: 0,
				alarm: false,
				alarmSince: null,
			},
			event: state.alarm ? "recovered" : "ok",
		};
	}
	const missed = state.missed + 1;
	if (missed >= MISSED_ROUNDS_FOR_ALARM && !state.alarm) {
		return {
			state: { ...base, missed, alarm: true, alarmSince: wallNow },
			event: "alarm",
		};
	}
	return { state: { ...base, missed }, event: "missed" };
}

/** Reads only; the watchdog never writes planner.db. */
export function readLeaseForWatchdog(db: PlannerDatabase): LeaseReading | null {
	const row = db
		.prepare(
			"SELECT heartbeat_at, expires_at, holder, mode FROM lease WHERE id = 1",
		)
		.get();
	if (!row) return null;
	return {
		heartbeatAt: num(row.heartbeat_at) ?? 0,
		expiresAt: num(row.expires_at) ?? 0,
		holder: str(row.holder) ?? "",
		mode: str(row.mode) ?? "",
	};
}

export interface WatchdogAlarm {
	state: "alarm" | "recovered";
	since: number | null;
	missedRounds: number;
	lastHeartbeatAt: number | null;
	holder: string | null;
	writtenAt: number;
}

/** The watchdog's own file, private to the owner, replaced in one step. */
export async function writeWatchdogAlarm(
	path: string,
	alarm: WatchdogAlarm,
): Promise<void> {
	await mkdir(dirname(path), { recursive: true, mode: 0o700 });
	const temporary = `${path}.${process.pid}.tmp`;
	await writeFile(temporary, `${JSON.stringify(alarm, null, 2)}\n`, {
		mode: 0o600,
	});
	await chmod(temporary, 0o600);
	await rename(temporary, path);
}
