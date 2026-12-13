import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import demo from "../contract/example-snapshots/demo-001.json";
import {
	createSimulatedPlanner,
	type SimulatedPlanner,
	TestClock,
} from "../simulation/simulated-planner";
import { addCommand } from "../store/command-inbox";
import { readLease } from "../store/coordinator-lease";
import { readDecisions } from "../store/decisions-store";
import { liveReservations } from "../store/reservations";

const NOON = Date.parse("2026-12-13T12:00:00Z");
const root = mkdtempSync(join(tmpdir(), "planner-coordinator-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const nextPath = () => {
	n += 1;
	return join(root, `case-${n}`, "planner-sim.db");
};

async function demoPlanner(
	patch: Partial<Parameters<typeof createSimulatedPlanner>[0]> = {},
): Promise<SimulatedPlanner> {
	const sim = await createSimulatedPlanner({
		dbPath: nextPath(),
		start: NOON,
		...patch,
	});
	sim.reader.set("crm-test", demo);
	return sim;
}

const withSessions = (sessions: unknown[]) => ({
	...structuredClone(demo),
	sessions,
});

describe("planner coordinator", () => {
	test("demo-001 in simulation reserves and registers F3 once", async () => {
		const sim = await demoPlanner();
		const first = await sim.coordinator.requestRound();
		expect(first.held).toBe(true);
		expect(first.reserved).toEqual([
			{
				kind: "registered",
				key: "crm-test/P/F3",
				assignmentId: expect.stringMatching(/^asg_/),
			},
		]);
		const second = await sim.coordinator.requestRound();
		expect(second.reserved).toEqual([]);
		expect(sim.executor.registrations()).toHaveLength(1);
		const stored = readDecisions(sim.db).find((d) => d.key === "crm-test/P/F3");
		expect(stored?.current.reason.code).toBe("running");
		expect(stored?.previous?.decision).toBe("start");
		expect(first.comparisons[0]?.decisiveRule?.code).toBe("no-file-overlap");
		await sim.close();
	});

	test("read-only decides and stores, and never hands anything out", async () => {
		const sim = await demoPlanner({ mode: "read-only" });
		const round = await sim.coordinator.requestRound();
		expect(round.decided?.proposals).toEqual(["crm-test/P/F3"]);
		expect(round.reserved).toEqual([]);
		expect(sim.executor.registrations()).toEqual([]);
		expect(liveReservations(sim.db)).toEqual([]);
		await sim.close();
	});

	test("a manual and an automatic start give one reservation and one assignment, also across a restart", async () => {
		const path = nextPath();
		const sim = await createSimulatedPlanner({ dbPath: path, start: NOON });
		sim.reader.set("crm-test", demo);
		await sim.coordinator.requestRound();
		sim.reader.set(
			"crm-test",
			withSessions([
				{
					planId: "P",
					phaseId: "F3",
					state: "working",
					lastProgressAt: null,
					owner: "manual",
					alive: true,
				},
			]),
		);
		await sim.coordinator.requestRound();
		await sim.close();

		const clock = new TestClock(NOON + 60_000);
		const again = await createSimulatedPlanner({
			dbPath: path,
			start: NOON,
			clock,
			holder: "after-restart",
		});
		again.reader.set("crm-test", demo);
		clock.advance(6 * 60_000);
		again.usage = { percent: 10, fetchedAt: clock.now(), account: "a" };
		again.machine = {
			freeMemoryPercent: 50,
			load15: 1,
			cores: 10,
			measuredAt: clock.now(),
		};
		const round = await again.coordinator.requestRound();
		expect(round.held).toBe(true);
		expect(again.executor.registrations()).toHaveLength(1);
		expect(liveReservations(again.db).map((r) => [r.key, r.owner])).toEqual([
			["crm-test/P/F3", "auto"],
		]);
		await again.close();
	});

	test("a manual session first keeps the automatic start out", async () => {
		const sim = await demoPlanner();
		sim.reader.set(
			"crm-test",
			withSessions([
				{
					planId: "P",
					phaseId: "F3",
					state: "working",
					lastProgressAt: null,
					owner: "manual",
					alive: true,
				},
			]),
		);
		const round = await sim.coordinator.requestRound();
		expect(round.reserved).toEqual([]);
		expect(liveReservations(sim.db).map((r) => r.owner)).toEqual(["manual"]);
		expect(sim.executor.registrations()).toEqual([]);
		await sim.close();
	});

	test("a crash between reserving and registering registers the same assignment again", async () => {
		const sim = await demoPlanner();
		const register = sim.executor.register.bind(sim.executor);
		let failOnce = true;
		sim.executor.register = async (assignment) => {
			if (failOnce) {
				failOnce = false;
				throw new Error("crash");
			}
			return register(assignment);
		};
		const crashed = await sim.coordinator.requestRound();
		expect(crashed.error).toBe("crash");
		expect(sim.executor.registrations()).toEqual([]);
		const reservation = liveReservations(sim.db)[0];
		expect(reservation?.assignmentId).toMatch(/^asg_/);
		await sim.coordinator.requestRound();
		expect(sim.executor.registrations().map((r) => r.assignmentId)).toEqual([
			reservation?.assignmentId ?? "missing",
		]);
		expect(liveReservations(sim.db)).toHaveLength(1);
		await sim.close();
	});

	test("an emergency stop in the middle of a round prevents the registration", async () => {
		const sim = await demoPlanner();
		const read = sim.reader.read.bind(sim.reader);
		sim.reader.read = async (projectId, now) => {
			await addCommand(
				sim.db,
				{
					dedupeKey: "stop-1",
					command: { kind: "emergency-stop-on" },
					origin: { organizationId: null, hostId: null, projectId: null },
				},
				now,
			);
			return read(projectId, now);
		};
		const round = await sim.coordinator.requestRound();
		expect(round.reserved).toEqual([
			{ kind: "skipped", key: "crm-test/P/F3", why: "emergency-stop" },
		]);
		expect(sim.executor.registrations()).toEqual([]);
		expect(liveReservations(sim.db)).toEqual([]);
		const next = await sim.coordinator.requestRound();
		const f3 = next.decided?.decisions.find((d) => d.phaseId === "F3");
		expect([f3?.reason.code, f3?.wouldBe]).toEqual(["emergency-stop", "start"]);
		await sim.close();
	});

	test("two coordinators on one database: one gives out work, the other waits", async () => {
		const path = nextPath();
		const clock = new TestClock(NOON);
		const a = await createSimulatedPlanner({
			dbPath: path,
			start: NOON,
			clock,
			holder: "a",
		});
		const b = await createSimulatedPlanner({
			dbPath: path,
			start: NOON,
			clock,
			holder: "b",
		});
		a.reader.set("crm-test", demo);
		b.reader.set("crm-test", demo);
		const [ra, rb] = await Promise.all([
			a.coordinator.requestRound(),
			b.coordinator.requestRound(),
		]);
		expect([ra.held, rb.held].filter(Boolean)).toHaveLength(1);
		expect(a.executor.registrations()).toHaveLength(1);
		await a.close();
		await b.close();
	});

	test("a round longer than the lease writes nothing more once another took over", async () => {
		const path = nextPath();
		const clock = new TestClock(NOON);
		const a = await createSimulatedPlanner({
			dbPath: path,
			start: NOON,
			clock,
			holder: "a",
			leaseTtlMs: 60_000,
		});
		const b = await createSimulatedPlanner({
			dbPath: path,
			start: NOON,
			clock,
			holder: "b",
			leaseTtlMs: 60_000,
		});
		a.reader.set("crm-test", demo);
		b.reader.set("crm-test", demo);
		const read = a.reader.read.bind(a.reader);
		a.reader.read = async (projectId, now) => {
			clock.advance(2 * 60_000);
			await b.coordinator.requestRound();
			return read(projectId, now);
		};
		const slow = await a.coordinator.requestRound();
		expect(slow.error).toBe("lease-lost");
		expect(readLease(a.db)?.holder).toBe("b");
		expect(a.executor.registrations()).toHaveLength(1);
		await a.close();
		await b.close();
	});

	test("a missing reader keeps the known phases waiting with the reason", async () => {
		const sim = await demoPlanner({ mode: "read-only" });
		await sim.coordinator.requestRound();
		sim.reader.set("crm-test", { ...structuredClone(demo), version: 9 });
		const round = await sim.coordinator.requestRound();
		const f3 = round.decided?.decisions.find((d) => d.phaseId === "F3");
		expect(f3?.reason).toEqual({
			code: "source-missing",
			params: { source: "snapshot", problem: "unsupported-version" },
		});
		await sim.close();
	});
});
