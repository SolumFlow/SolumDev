import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type { PlannerConfig } from "../config/planner-config";
import demo from "../contract/example-snapshots/demo-001.json";
import {
	ASSIGNMENT_WEEKLY_USAGE_TABLE,
	capacityFromWeeklyUsage,
	DEFAULT_WEEKLY_USAGE_TABLE,
} from "../decide/capacity-from-weekly-usage";
import type { SessionReport } from "../decide/live-sessions";
import {
	INITIAL_WATCHDOG_STATE,
	readLeaseForWatchdog,
	watchdogStep,
} from "../monitor/external-watchdog";
import { localDeliveryCount } from "../monitor/local-notification-channel";
import { addCommand, plannerCommandSchema } from "../store/command-inbox";
import { withLease } from "../store/coordinator-lease";
import { readDecisions, readProjectStatuses } from "../store/decisions-store";
import { readIncidents } from "../store/incidents";
import { listNotifications, recordNotification } from "../store/outbox";
import { liveReservations } from "../store/reservations";
import {
	createSimulatedPlanner,
	type SimulatedPlanner,
	TestClock,
} from "./simulated-planner";

const phaseExpect = z.object({
	decision: z.string().optional(),
	reason: z.string().optional(),
	wouldBe: z.string().nullable().optional(),
	group: z.string().optional(),
});

const expectSchema = z.object({
	phases: z.record(z.string(), phaseExpect).optional(),
	proposals: z.array(z.string()).optional(),
	registered: z.number().optional(),
	reserved: z.array(z.string()).optional(),
	live: z.array(z.string()).optional(),
	incidents: z
		.array(
			z.object({
				numbers: z.array(z.number()),
				diagnosis: z.string().optional(),
			}),
		)
		.optional(),
	diagnoses: z.number().optional(),
	notifications: z.record(z.string(), z.number()).optional(),
	legacy: z
		.record(
			z.string(),
			z.object({
				candidate: z.string().nullable(),
				reason: z.string().nullable(),
				rule: z.string().nullable(),
			}),
		)
		.optional(),
	assignmentsPerProject: z.record(z.string(), z.number()).optional(),
	heldBy: z.string().optional(),
	error: z.string().nullable().optional(),
});

const stepSchema = z.object({
	label: z.string(),
	advanceMinutes: z.number().default(0),
	projects: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
	dropProjects: z.array(z.string()).optional(),
	usagePercent: z.number().nullable().optional(),
	machine: z
		.object({
			freeMemoryPercent: z.number(),
			load15: z.number(),
			cores: z.number(),
		})
		.optional(),
	hostSessions: z.array(z.record(z.string(), z.unknown())).optional(),
	commands: z.array(plannerCommandSchema).optional(),
	stopDuringRound: z.boolean().optional(),
	usageAfterFirstRegistration: z.number().optional(),
	executorUnreachable: z.boolean().optional(),
	restart: z.boolean().optional(),
	expect: expectSchema.default({}),
});

const weeklySchema = z.object({
	percent: z.number().nullable(),
	table: z.enum(["default", "assignment"]),
	most: z.number(),
	allowed: z.string(),
});

export const scenarioSchema = z.discriminatedUnion("kind", [
	z.object({
		kind: z.literal("rounds"),
		name: z.string(),
		expectation: z.string(),
		start: z.string(),
		mode: z.enum(["simulation", "read-only"]).default("simulation"),
		config: z.record(z.string(), z.unknown()).default({}),
		steps: z.array(stepSchema).min(1),
	}),
	z.object({
		kind: z.literal("weekly-table"),
		name: z.string(),
		expectation: z.string(),
		cases: z.array(weeklySchema).min(1),
	}),
	z.object({
		kind: z.literal("two-holders"),
		name: z.string(),
		expectation: z.string(),
		start: z.string(),
	}),
	z.object({
		kind: z.literal("watchdog"),
		name: z.string(),
		expectation: z.string(),
		start: z.string(),
	}),
]);
export type Scenario = z.infer<typeof scenarioSchema>;

export interface ScenarioResult {
	name: string;
	expectation: string;
	lines: string[];
	mismatches: string[];
}

const MIN = 60_000;

function snapshotFrom(
	projectId: string,
	raw: Record<string, unknown>,
): Record<string, unknown> {
	const { $base, ...rest } = raw;
	const base = $base === "demo-001" ? structuredClone(demo) : {};
	return { ...base, ...rest, projectId };
}

function differs(
	where: string,
	expected: unknown,
	actual: unknown,
	out: string[],
): void {
	if (JSON.stringify(expected) !== JSON.stringify(actual)) {
		out.push(
			`${where}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
		);
	}
}

async function runRounds(
	scenario: Extract<Scenario, { kind: "rounds" }>,
	dir: string,
): Promise<ScenarioResult> {
	const lines: string[] = [];
	const mismatches: string[] = [];
	const clock = new TestClock(Date.parse(scenario.start));
	const dbPath = join(dir, "planner-sim.db");
	let generation = 0;
	const open = async (): Promise<SimulatedPlanner> => {
		generation += 1;
		return createSimulatedPlanner({
			dbPath,
			start: clock.now(),
			clock,
			mode: scenario.mode,
			holder: `simulation-${generation}`,
			config: scenario.config as Partial<PlannerConfig>,
		});
	};
	let sim = await open();
	const shown = new Map<string, Record<string, unknown>>();
	for (const step of scenario.steps) {
		clock.advance(step.advanceMinutes * MIN);
		if (step.restart) {
			await sim.close();
			clock.advance(6 * MIN);
			sim = await open();
		}
		for (const [projectId, raw] of Object.entries(step.projects ?? {}))
			shown.set(projectId, raw);
		for (const projectId of step.dropProjects ?? []) shown.delete(projectId);
		for (const projectId of sim.reader.projectIds()) sim.reader.drop(projectId);
		for (const [projectId, raw] of shown) {
			const keep = raw.measuredAt !== undefined;
			sim.reader.set(projectId, snapshotFrom(projectId, raw), {
				restamp: !keep,
			});
		}
		if (step.usagePercent !== undefined) {
			sim.usage =
				step.usagePercent === null
					? null
					: {
							percent: step.usagePercent,
							fetchedAt: clock.now(),
							account: "simulation",
						};
		} else if (sim.usage) {
			sim.usage = { ...sim.usage, fetchedAt: clock.now() };
		}
		sim.machine = {
			...(step.machine ?? { freeMemoryPercent: 50, load15: 1, cores: 10 }),
			measuredAt: clock.now(),
		};
		sim.hostSessions = (step.hostSessions ?? []) as unknown as SessionReport[];
		for (const [index, command] of (step.commands ?? []).entries()) {
			await addCommand(
				sim.db,
				{
					dedupeKey: `${scenario.name}-${step.label}-${index}`,
					command,
					origin: { organizationId: null, hostId: null, projectId: null },
				},
				clock.now(),
			);
		}
		sim.executor.setUnreachable(step.executorUnreachable === true);
		const restore: (() => void)[] = [];
		if (step.stopDuringRound) {
			const read = sim.reader.read.bind(sim.reader);
			sim.reader.read = async (projectId, now) => {
				await addCommand(
					sim.db,
					{
						dedupeKey: `${scenario.name}-${step.label}-stop`,
						command: { kind: "emergency-stop-on" },
						origin: { organizationId: null, hostId: null, projectId: null },
					},
					now,
				);
				return read(projectId, now);
			};
			restore.push(() => {
				sim.reader.read = read;
			});
		}
		if (step.usageAfterFirstRegistration !== undefined) {
			const register = sim.executor.register.bind(sim.executor);
			const after = step.usageAfterFirstRegistration;
			sim.executor.register = async (assignment) => {
				const result = await register(assignment);
				sim.usage = {
					percent: after,
					fetchedAt: clock.now(),
					account: "simulation",
				};
				return result;
			};
			restore.push(() => {
				sim.executor.register = register;
			});
		}
		const round = await sim.coordinator.requestRound();
		for (const undo of restore) undo();

		lines.push(
			`· ${step.label} (${new Date(clock.now()).toISOString().slice(11, 16)} UTC)`,
		);
		for (const decision of round.decided?.decisions ?? []) {
			const params = Object.entries(decision.reason.params)
				.filter(([, value]) => value !== null)
				.map(([key, value]) => `${key}=${value}`)
				.join(" ");
			lines.push(
				`    ${decision.key}: ${decision.decision} (${decision.reason.code}${params ? ` ${params}` : ""})${decision.wouldBe ? ` would be ${decision.wouldBe}` : ""}`,
			);
		}
		for (const outcome of round.reserved) {
			lines.push(
				`    → ${outcome.kind === "registered" ? `registered ${outcome.key}` : `skipped ${outcome.key}: ${outcome.why}`}`,
			);
		}
		if (round.error) lines.push(`    ! ${round.error}`);

		const want = step.expect;
		const where = (what: string) => `${step.label} › ${what}`;
		if (want.error !== undefined)
			differs(where("error"), want.error, round.error, mismatches);
		const stored = new Map(
			readDecisions(sim.db).map((item) => [item.key, item.current]),
		);
		for (const [key, expected] of Object.entries(want.phases ?? {})) {
			const actual =
				round.decided?.decisions.find((item) => item.key === key) ??
				stored.get(key);
			if (!actual) {
				mismatches.push(`${where(key)}: no decision`);
				continue;
			}
			if (expected.decision)
				differs(
					where(`${key} decision`),
					expected.decision,
					actual.decision,
					mismatches,
				);
			if (expected.reason)
				differs(
					where(`${key} reason`),
					expected.reason,
					actual.reason.code,
					mismatches,
				);
			if (expected.wouldBe !== undefined)
				differs(
					where(`${key} wouldBe`),
					expected.wouldBe,
					actual.wouldBe,
					mismatches,
				);
			if (expected.group)
				differs(
					where(`${key} group`),
					expected.group,
					actual.group,
					mismatches,
				);
		}
		if (want.proposals)
			differs(
				where("proposals"),
				want.proposals,
				round.decided?.proposals ?? [],
				mismatches,
			);
		if (want.registered !== undefined)
			differs(
				where("registered"),
				want.registered,
				sim.executor.registrations().length,
				mismatches,
			);
		if (want.reserved) {
			const actual = round.reserved.map((item) =>
				item.kind === "registered"
					? `registered ${item.key}`
					: `skipped ${item.key}: ${item.why}`,
			);
			differs(where("reserved"), want.reserved, actual, mismatches);
		}
		if (want.live) {
			const actual = liveReservations(sim.db)
				.map((item) => `${item.key} ${item.owner} ${item.state}`)
				.sort();
			differs(
				where("live reservations"),
				[...want.live].sort(),
				actual,
				mismatches,
			);
		}
		if (want.incidents) {
			const actual = readIncidents(sim.db)
				.filter((item) => item.state === "open")
				.map((item) => ({
					numbers: item.numbers,
					diagnosis: item.diagnosisAssignmentId
						? "started"
						: (item.diagnosisNote ?? "none"),
				}));
			const expected = want.incidents.map((item) => ({
				numbers: item.numbers,
				diagnosis: item.diagnosis ?? "started",
			}));
			differs(where("incidents"), expected, actual, mismatches);
		}
		if (want.diagnoses !== undefined) {
			differs(
				where("diagnoses"),
				want.diagnoses,
				sim.db
					.prepare("SELECT id FROM assignments WHERE kind = 'diagnose'")
					.all().length,
				mismatches,
			);
		}
		if (want.notifications) {
			const counts: Record<string, number> = {};
			for (const item of listNotifications(sim.db, 500))
				counts[item.kind] = (counts[item.kind] ?? 0) + 1;
			for (const [kind, count] of Object.entries(want.notifications))
				differs(
					where(`notifications ${kind}`),
					count,
					counts[kind] ?? 0,
					mismatches,
				);
		}
		if (want.legacy) {
			for (const [projectId, expected] of Object.entries(want.legacy)) {
				const comparison =
					readProjectStatuses(sim.db).find(
						(item) => item.projectId === projectId,
					)?.comparison ?? null;
				differs(
					where(`legacy ${projectId}`),
					expected,
					comparison
						? {
								candidate: comparison.legacyCandidate,
								reason: comparison.legacyReason,
								rule: comparison.decisiveRule?.code ?? null,
							}
						: null,
					mismatches,
				);
			}
		}
		if (want.assignmentsPerProject) {
			const rows = sim.db
				.prepare(
					"SELECT a.project_id AS a, r.project_id AS r, a.phase_id AS ap, r.phase_id AS rp FROM assignments a JOIN reservations r ON r.id = a.reservation_id",
				)
				.all();
			const counts: Record<string, number> = {};
			for (const row of rows) {
				if (row.a !== row.r || row.ap !== row.rp)
					mismatches.push(
						`${where("assignment")}: ${String(row.a)} belongs to reservation of ${String(row.r)}`,
					);
				counts[String(row.a)] = (counts[String(row.a)] ?? 0) + 1;
			}
			differs(
				where("assignments per project"),
				want.assignmentsPerProject,
				counts,
				mismatches,
			);
		}
		if (want.heldBy)
			differs(
				where("lease"),
				want.heldBy,
				round.held ? "this" : "other",
				mismatches,
			);
	}
	await sim.close();
	return {
		name: scenario.name,
		expectation: scenario.expectation,
		lines,
		mismatches,
	};
}

function runWeeklyTable(
	scenario: Extract<Scenario, { kind: "weekly-table" }>,
): ScenarioResult {
	const lines: string[] = [];
	const mismatches: string[] = [];
	const now = Date.parse("2026-12-13T12:00:00Z");
	for (const item of scenario.cases) {
		const table =
			item.table === "default"
				? DEFAULT_WEEKLY_USAGE_TABLE
				: ASSIGNMENT_WEEKLY_USAGE_TABLE;
		const verdict = capacityFromWeeklyUsage(
			item.percent === null
				? null
				: { percent: item.percent, fetchedAt: now, account: "simulation" },
			table,
			now,
		);
		lines.push(
			`    ${item.table} ${item.percent ?? "unknown"}% → most ${verdict.most}, ${verdict.allowed}`,
		);
		differs(
			`${item.table} ${item.percent}%`,
			{ most: item.most, allowed: item.allowed },
			{ most: verdict.most, allowed: verdict.allowed },
			mismatches,
		);
	}
	return {
		name: scenario.name,
		expectation: scenario.expectation,
		lines,
		mismatches,
	};
}

async function runTwoHolders(
	scenario: Extract<Scenario, { kind: "two-holders" }>,
	dir: string,
): Promise<ScenarioResult> {
	const lines: string[] = [];
	const mismatches: string[] = [];
	const clock = new TestClock(Date.parse(scenario.start));
	const dbPath = join(dir, "planner-sim.db");
	const a = await createSimulatedPlanner({
		dbPath,
		start: clock.now(),
		clock,
		holder: "old",
		leaseTtlMs: MIN,
	});
	const b = await createSimulatedPlanner({
		dbPath,
		start: clock.now(),
		clock,
		holder: "new",
		leaseTtlMs: MIN,
	});
	a.reader.set(
		"sim-crm-test",
		{ ...structuredClone(demo), projectId: "sim-crm-test" },
		{ restamp: true },
	);
	b.reader.set(
		"sim-crm-test",
		{ ...structuredClone(demo), projectId: "sim-crm-test" },
		{ restamp: true },
	);
	const read = a.reader.read.bind(a.reader);
	a.reader.read = async (projectId, now) => {
		clock.advance(2 * MIN);
		const takeover = await b.coordinator.requestRound();
		lines.push(
			`    new holder took over: ${takeover.held}, generation ${takeover.generation}`,
		);
		return read(projectId, now);
	};
	const slow = await a.coordinator.requestRound();
	lines.push(`    old holder's slow round ended with: ${slow.error}`);
	differs("old holder", "lease-lost", slow.error, mismatches);
	differs("registrations", 1, a.executor.registrations().length, mismatches);
	differs("live reservations", 1, liveReservations(a.db).length, mismatches);
	await a.close();
	await b.close();
	return {
		name: scenario.name,
		expectation: scenario.expectation,
		lines,
		mismatches,
	};
}

async function runWatchdog(
	scenario: Extract<Scenario, { kind: "watchdog" }>,
	dir: string,
): Promise<ScenarioResult> {
	const lines: string[] = [];
	const mismatches: string[] = [];
	const clock = new TestClock(Date.parse(scenario.start));
	const dbPath = join(dir, "planner-sim.db");
	const sim = await createSimulatedPlanner({
		dbPath,
		start: clock.now(),
		clock,
		holder: "before",
	});
	sim.reader.set(
		"sim-crm-test",
		{ ...structuredClone(demo), projectId: "sim-crm-test" },
		{ restamp: true },
	);
	await sim.coordinator.requestRound();
	const generation = sim.coordinator.currentGeneration as number;
	const { id } = withLease(sim.db, "before", generation, clock.now(), () =>
		recordNotification(
			sim.db,
			{
				projectId: "sim-crm-test",
				kind: "check-failed",
				subject: "pr-301",
				headSha: "3".repeat(40),
				occurrence: 1,
				isAction: false,
				params: { number: 301 },
			},
			clock.now(),
		),
	);
	lines.push(
		"    the coordinator stops between recording a notification and delivering it",
	);
	let state = INITIAL_WATCHDOG_STATE;
	const events: string[] = [];
	for (let round = 0; round < 4; round += 1) {
		clock.advance(2 * MIN);
		const step = watchdogStep(state, readLeaseForWatchdog(sim.db), clock.now());
		state = step.state;
		events.push(step.event);
	}
	lines.push(`    watchdog rounds: ${events.join(", ")}`);
	differs(
		"watchdog",
		["first", "missed", "missed", "alarm"],
		events,
		mismatches,
	);
	sim.db.close();
	clock.advance(2 * MIN);
	const again = await createSimulatedPlanner({
		dbPath,
		start: clock.now(),
		clock,
		holder: "after",
	});
	again.reader.set(
		"sim-crm-test",
		{ ...structuredClone(demo), projectId: "sim-crm-test" },
		{ restamp: true },
	);
	await again.coordinator.requestRound();
	await again.coordinator.requestRound();
	const step = watchdogStep(state, readLeaseForWatchdog(again.db), clock.now());
	lines.push(
		`    after the restart: watchdog ${step.event}, notification delivered ${localDeliveryCount(again.db, id)} time(s)`,
	);
	differs("watchdog after restart", "recovered", step.event, mismatches);
	differs("deliveries", 1, localDeliveryCount(again.db, id), mismatches);
	await again.close();
	return {
		name: scenario.name,
		expectation: scenario.expectation,
		lines,
		mismatches,
	};
}

/** Runs one scenario on its own temporary database; nothing outside it is touched. */
export async function runScenario(raw: unknown): Promise<ScenarioResult> {
	const scenario = scenarioSchema.parse(raw);
	const dir = await mkdtemp(join(tmpdir(), "planner-scenario-"));
	try {
		switch (scenario.kind) {
			case "rounds":
				return await runRounds(scenario, dir);
			case "weekly-table":
				return runWeeklyTable(scenario);
			case "two-holders":
				return await runTwoHolders(scenario, dir);
			case "watchdog":
				return await runWatchdog(scenario, dir);
		}
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}
