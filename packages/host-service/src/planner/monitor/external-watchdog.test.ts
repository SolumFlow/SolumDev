import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { acquireLease, heartbeat } from "../store/coordinator-lease";
import { openBunPlannerDatabase } from "../store/open-bun-planner-database";
import { migratePlannerDatabase } from "../store/planner-migrations";
import {
	WATCHDOG_INTERVAL_MS as I,
	INITIAL_WATCHDOG_STATE,
	type LeaseReading,
	readLeaseForWatchdog,
	type WatchdogEvent,
	watchdogStep,
	writeWatchdogAlarm,
} from "./external-watchdog";

const root = mkdtempSync(join(tmpdir(), "planner-watchdog-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const lease = (heartbeatAt: number): LeaseReading => ({
	heartbeatAt,
	expiresAt: heartbeatAt + 300_000,
	holder: "h",
	mode: "simulation",
});

function run(readings: [number, LeaseReading | null][]): WatchdogEvent[] {
	let state = INITIAL_WATCHDOG_STATE;
	return readings.map(([wall, reading]) => {
		const step = watchdogStep(state, reading, wall);
		state = step.state;
		return step.event;
	});
}

describe("external watchdog", () => {
	test("three missed rounds give an alarm, two do not", () => {
		expect(
			run([
				[0, lease(1)],
				[I, lease(1)],
				[2 * I, lease(1)],
			]),
		).toEqual(["first", "missed", "missed"]);
		expect(
			run([
				[0, lease(1)],
				[I, lease(1)],
				[2 * I, lease(1)],
				[3 * I, lease(1)],
			]),
		).toEqual(["first", "missed", "missed", "alarm"]);
	});

	test("a round in which the Mac slept does not count", () => {
		expect(
			run([
				[0, lease(1)],
				[I, lease(1)],
				[2 * I, lease(1)],
				[10 * I, lease(1)],
				[11 * I, lease(1)],
			]),
		).toEqual(["first", "missed", "missed", "slept", "alarm"]);
		expect(
			run([
				[0, lease(1)],
				[I, lease(1)],
				[2 * I, lease(1)],
				[10 * I, lease(1)],
			]),
		).toEqual(["first", "missed", "missed", "slept"]);
	});

	test("a slow round with a running heartbeat gives no alarm, and a moving heartbeat recovers", () => {
		expect(
			run([
				[0, lease(1)],
				[I, lease(2)],
				[2 * I, lease(3)],
				[3 * I, lease(4)],
				[4 * I, lease(5)],
			]),
		).toEqual(["first", "ok", "ok", "ok", "ok"]);
		expect(
			run([
				[0, lease(1)],
				[I, lease(1)],
				[2 * I, lease(1)],
				[3 * I, lease(1)],
				[4 * I, lease(9)],
			]),
		).toEqual(["first", "missed", "missed", "alarm", "recovered"]);
	});

	test("a released lease is a planner that stopped on purpose", () => {
		expect(
			run([
				[0, lease(1)],
				[I, { ...lease(1), expiresAt: 0 }],
				[2 * I, null],
			]),
		).toEqual(["first", "no-planner", "no-planner"]);
	});

	test("it reads the lease read-only and writes the alarm to its own private file", async () => {
		const path = join(root, "planner", "planner-sim.db");
		const writer = await openBunPlannerDatabase(path);
		migratePlannerDatabase(writer, 0);
		const generation = acquireLease(
			writer,
			{ holder: "h", pid: 1, organizationId: "o", mode: "simulation" },
			1_000,
			300_000,
		) as number;
		heartbeat(writer, "h", generation, 2_000, 300_000);
		const reader = await openBunPlannerDatabase(path, { readonly: true });
		expect(readLeaseForWatchdog(reader)?.heartbeatAt).toBe(2_000);
		expect(() =>
			reader.prepare("UPDATE lease SET heartbeat_at = 0").run(),
		).toThrow();
		const alarmFile = join(root, "planner", "planner-alarm.json");
		await writeWatchdogAlarm(alarmFile, {
			state: "alarm",
			since: 5,
			missedRounds: 3,
			lastHeartbeatAt: 2_000,
			holder: "h",
			writtenAt: 6,
		});
		expect(statSync(alarmFile).mode & 0o777).toBe(0o600);
		expect(JSON.parse(readFileSync(alarmFile, "utf8")).state).toBe("alarm");
		reader.close();
		writer.close();
	});
});
