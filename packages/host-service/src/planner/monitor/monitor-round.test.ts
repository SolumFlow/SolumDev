import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import demo from "../contract/example-snapshots/demo-001.json";
import type { SnapshotPullRequest } from "../contract/planning-snapshot-schema";
import {
	createSimulatedPlanner,
	type SimulatedPlanner,
	TestClock,
} from "../simulation/simulated-planner";
import { addCommand } from "../store/command-inbox";
import { acquireLease, withLease } from "../store/coordinator-lease";
import { readIncidents } from "../store/incidents";
import {
	listNotifications,
	markNotificationRead,
	recordNotification,
} from "../store/outbox";
import { readRepairAttempts } from "../store/repair-attempts";
import { localDeliveryCount } from "./local-notification-channel";

const START = Date.parse("2026-12-13T14:00:00Z");
const root = mkdtempSync(join(tmpdir(), "planner-monitor-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const nextPath = () => {
	n += 1;
	return join(root, `case-${n}`, "planner-sim.db");
};
const sha = (c: string) => c.repeat(40);

type Pr = Partial<SnapshotPullRequest> &
	Pick<SnapshotPullRequest, "number" | "state">;
const pr = (input: Pr): SnapshotPullRequest => ({
	headSha: sha(String(input.number % 10)),
	testedBaseSha: null,
	runId: null,
	attempt: null,
	stateSince: null,
	...input,
});

const SHARED = {
	failingStep: "install",
	errorSignature: "ENOSPC: no space left on device",
	sharedInfra: true,
};

function show(
	sim: SimulatedPlanner,
	prs: SnapshotPullRequest[],
	projectId = "crm-test",
) {
	const snapshot = { ...structuredClone(demo), projectId, pullRequests: prs };
	sim.reader.set(projectId, snapshot, { restamp: true });
}

async function planner(
	path = nextPath(),
	patch: Partial<Parameters<typeof createSimulatedPlanner>[0]> = {},
) {
	const clock = patch.clock ?? new TestClock(START);
	return createSimulatedPlanner({
		dbPath: path,
		start: START,
		clock,
		config: {
			testsPerProject: {
				"crm-test": ["e2e/inbox.spec.ts", "e2e/agenda.spec.ts"],
			},
		},
		...patch,
	});
}

const ago = (minutes: number) =>
	new Date(START - minutes * 60_000).toISOString();
const diagnoses = (sim: SimulatedPlanner) =>
	sim.db.prepare("SELECT id FROM assignments WHERE kind = 'diagnose'").all()
		.length;

describe("monitoring that keeps running", () => {
	test("the first round reports a check that already waits two hours", async () => {
		const sim = await planner();
		show(sim, [
			pr({ number: 7, state: "waiting-server-queue", stateSince: ago(120) }),
		]);
		await sim.coordinator.requestRound();
		const [note] = listNotifications(sim.db);
		expect(note?.kind).toBe("check-stuck");
		expect(note?.params.waitedMinutes).toBe(120);
		expect([note?.isAction, note?.deliveredAt !== null, note?.readAt]).toEqual([
			false,
			true,
			null,
		]);
		await sim.close();
	});

	test("one failed PR is no incident; the second equal one makes one incident with both", async () => {
		const sim = await planner();
		show(sim, [pr({ number: 1, state: "failed", ...SHARED })]);
		await sim.coordinator.requestRound();
		expect(readIncidents(sim.db)).toEqual([]);
		show(sim, [
			pr({ number: 1, state: "failed", ...SHARED }),
			pr({ number: 2, state: "failed", ...SHARED }),
		]);
		await sim.coordinator.requestRound();
		const incidents = readIncidents(sim.db);
		expect(incidents.map((i) => [i.numbers, i.cause, i.state])).toEqual([
			[[1, 2], "unknown", "open"],
		]);
		expect(diagnoses(sim)).toBe(1);
		await sim.close();
	});

	test("four equal PRs at 14:00 with Claude stopped give one lasting incident and one diagnosis, also after a restart", async () => {
		const path = nextPath();
		const clock = new TestClock(START);
		const four = [1, 2, 3, 4].map((number) =>
			pr({ number, state: "failed", stateSince: ago(30), ...SHARED }),
		);
		const sim = await planner(path, { clock });
		show(sim, four);
		await sim.coordinator.requestRound();
		clock.advance(2 * 60_000);
		await sim.coordinator.requestRound();
		await sim.close();

		clock.advance(6 * 60_000);
		const again = await planner(path, { clock, holder: "after-restart" });
		show(again, four);
		await again.coordinator.requestRound();
		const incidents = readIncidents(again.db);
		expect(incidents.map((i) => i.numbers)).toEqual([[1, 2, 3, 4]]);
		expect(diagnoses(again)).toBe(1);
		const diagnosisIds = new Set(
			again.db
				.prepare("SELECT id FROM assignments WHERE kind = 'diagnose'")
				.all()
				.map((row) => String(row.id)),
		);
		expect(
			again.executor
				.registrations()
				.filter((r) => diagnosisIds.has(r.assignmentId)),
		).toHaveLength(1);
		expect(
			listNotifications(again.db).filter((x) => x.kind === "incident"),
		).toHaveLength(1);
		expect(
			listNotifications(again.db).filter((x) => x.kind === "check-failed"),
		).toHaveLength(0);
		await again.close();
	});

	test("read-only and an emergency stop keep monitoring but start no diagnosis", async () => {
		const readOnly = await planner(nextPath(), { mode: "read-only" });
		show(readOnly, [
			pr({ number: 1, state: "failed", ...SHARED }),
			pr({ number: 2, state: "failed", ...SHARED }),
		]);
		await readOnly.coordinator.requestRound();
		expect(readIncidents(readOnly.db).map((i) => i.diagnosisNote)).toEqual([
			"read-only",
		]);
		expect(listNotifications(readOnly.db).map((x) => x.kind)).toEqual([
			"incident",
		]);
		await readOnly.close();

		const stopped = await planner();
		await addCommand(
			stopped.db,
			{
				dedupeKey: "s",
				command: { kind: "emergency-stop-on" },
				origin: { organizationId: null, hostId: null, projectId: null },
			},
			START,
		);
		show(stopped, [
			pr({ number: 1, state: "failed", ...SHARED }),
			pr({ number: 2, state: "failed", ...SHARED }),
		]);
		await stopped.coordinator.requestRound();
		expect(readIncidents(stopped.db).map((i) => i.diagnosisNote)).toEqual([
			"emergency-stop",
		]);
		expect(stopped.executor.registrations()).toEqual([]);
		await stopped.close();
	});

	test("a crash between recording and delivering gives exactly one delivery after the restart", async () => {
		const path = nextPath();
		const sim = await planner(path);
		const generation = acquireLease(
			sim.db,
			{
				holder: "before-crash",
				pid: 1,
				organizationId: "o",
				mode: "simulation",
			},
			START,
			60_000,
		) as number;
		const { id } = withLease(sim.db, "before-crash", generation, START, () =>
			recordNotification(
				sim.db,
				{
					projectId: "crm-test",
					kind: "check-failed",
					subject: "pr-5",
					headSha: sha("5"),
					occurrence: 1,
					isAction: false,
					params: { number: 5 },
				},
				START,
			),
		);
		sim.db.close();

		const clock = new TestClock(START + 6 * 60_000);
		const again = await planner(path, { clock });
		show(again, []);
		const first = await again.coordinator.requestRound();
		expect([first.held, first.error]).toEqual([true, null]);
		await again.coordinator.requestRound();
		expect(localDeliveryCount(again.db, id)).toBe(1);
		const note = listNotifications(again.db).find((x) => x.id === id);
		expect([note?.deliveredAt !== null, note?.readAt]).toEqual([true, null]);
		expect(markNotificationRead(again.db, id, START + 3)).toBe(true);
		expect(listNotifications(again.db).find((x) => x.id === id)?.readAt).toBe(
			START + 3,
		);
		await again.close();
	});

	test("a problem that comes back after it was solved gives a new notification", async () => {
		const sim = await planner();
		const stuck = pr({
			number: 9,
			state: "waiting-github",
			stateSince: ago(40),
		});
		show(sim, [stuck]);
		await sim.coordinator.requestRound();
		await sim.coordinator.requestRound();
		expect(listNotifications(sim.db)).toHaveLength(1);
		show(sim, [
			{
				...stuck,
				state: "running",
				stateSince: ago(1),
				lastProgressAt: ago(1),
			},
		]);
		await sim.coordinator.requestRound();
		show(sim, [stuck]);
		await sim.coordinator.requestRound();
		expect(
			listNotifications(sim.db)
				.map((x) => x.occurrence)
				.sort(),
		).toEqual([1, 2]);
		await sim.close();
	});

	test("the repair gate probes first, and after two failed repairs asks one decision that survives a restart", async () => {
		const path = nextPath();
		const clock = new TestClock(START);
		const base = demo.baseSha;
		const sim = await planner(path, { clock });
		const round = async (head: string, state: SnapshotPullRequest["state"]) => {
			show(sim, [
				pr({
					number: 3,
					state,
					headSha: sha(head),
					testedBaseSha: base,
					failingStep: "e2e",
				}),
			]);
			clock.advance(60_000);
			await sim.coordinator.requestRound();
		};
		await round("a", "failed");
		await round("b", "running");
		expect(readRepairAttempts(sim.db, "crm-test", 3)).toEqual([
			{
				attempt: 1,
				failedHeadSha: sha("a"),
				headSha: sha("b"),
				baseSha: base,
				probeTest: "e2e/inbox.spec.ts",
				state: "probe",
			},
		]);
		await round("b", "failed");
		await round("c", "running");
		await round("c", "failed");
		await round("d", "running");
		await sim.close();

		const again = await planner(path, { clock, holder: "after-restart" });
		show(again, [
			pr({
				number: 3,
				state: "running",
				headSha: sha("d"),
				testedBaseSha: base,
			}),
		]);
		clock.advance(6 * 60_000);
		await again.coordinator.requestRound();
		expect(
			readRepairAttempts(again.db, "crm-test", 3).map((a) => a.state),
		).toEqual(["failed", "failed"]);
		const decisions = listNotifications(again.db).filter(
			(x) => x.kind === "repair-decision",
		);
		expect(decisions.map((x) => x.isAction)).toEqual([true]);
		await again.close();
	});
});
