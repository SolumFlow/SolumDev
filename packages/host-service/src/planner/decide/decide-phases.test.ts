import { describe, expect, test } from "bun:test";
import demo from "../contract/example-snapshots/demo-001.json";
import unknownStatuses from "../contract/example-snapshots/unknown-statuses-and-listed-pull-requests.json";
import {
	type PlanningSnapshot,
	parsePlanningSnapshot,
} from "../contract/parse-planning-snapshot";
import type { PlanningSnapshotInput } from "../contract/planning-snapshot-schema";
import {
	ASSIGNMENT_WEEKLY_USAGE_TABLE,
	capacityFromWeeklyUsage,
} from "./capacity-from-weekly-usage";
import { compareWithLegacy } from "./compare-with-legacy";
import {
	type DecideInput,
	decidePhases,
	type PhaseDecision,
	type ReservationView,
} from "./decide-phases";
import type { LiveSession } from "./live-sessions";

const NOON = Date.parse("2026-12-13T12:00:00Z");

function snapshotOf(raw: unknown, readAt = NOON): PlanningSnapshot {
	const result = parsePlanningSnapshot(raw, { readAt });
	if (!result.ok) throw new Error(result.problem.code);
	return result.snapshot;
}

function demoWith(change: (raw: PlanningSnapshotInput) => void = () => {}) {
	const raw = structuredClone(demo) as unknown as PlanningSnapshotInput;
	change(raw);
	return raw;
}

function input(patch: Partial<DecideInput> = {}): DecideInput {
	return {
		now: NOON,
		projects: [
			{ projectId: "crm-test", snapshot: snapshotOf(demo), problem: null },
		],
		reservations: [],
		sessions: [],
		capacity: capacityFromWeeklyUsage(
			{ percent: 10, fetchedAt: NOON - 60_000, account: "a" },
			ASSIGNMENT_WEEKLY_USAGE_TABLE,
			NOON,
		),
		machine: {
			busy: false,
			measuredAt: NOON,
			freeMemoryPercent: 50,
			load15: 1,
		},
		limits: {
			maxOwnTotal: 5,
			maxLivePerPlan: 2,
			uncertainTimeoutMs: 30 * 60_000,
			checkIntervalMs: 2 * 60_000,
		},
		controls: {
			emergencyStop: false,
			newStartsPaused: false,
			pausedPlans: new Set(),
			priority: new Map(),
		},
		...patch,
	};
}

const byPhase = (decisions: PhaseDecision[], phase: string) => {
	const found = decisions.find((item) => item.phaseId === phase);
	if (!found) throw new Error(`no decision for ${phase}`);
	return found;
};

describe("decide phases", () => {
	test("demo-001: F1 in review, F2 waits on inbox.ts, F3 is the candidate", () => {
		const out = decidePhases(input());
		const f1 = byPhase(out.decisions, "F1");
		const f2 = byPhase(out.decisions, "F2");
		const f3 = byPhase(out.decisions, "F3");
		expect([f1.decision, f1.reason.code]).toEqual(["wait", "in-review"]);
		expect([f2.decision, f2.reason]).toEqual([
			"wait",
			{
				code: "file-overlap",
				params: { file: "inbox.ts", plan: "P", phase: "F1", pr: 101 },
			},
		]);
		expect([f3.decision, f3.reason.code]).toEqual(["start", "ready"]);
		expect(out.proposals).toEqual(["crm-test/P/F3"]);
		for (const item of out.decisions) {
			expect(item.source).toBeTruthy();
			expect(item.nextCheckAt).toBe(NOON + 2 * 60_000);
		}
		expect(f3.measuredAt).toBe(NOON);
	});

	test("demo-001: once F3 depends on F2, neither may start", () => {
		const raw = demoWith((r) => {
			const f3 = r.plans[0]?.phases[2];
			if (f3) f3.dependsOn = ["F2"];
		});
		const out = decidePhases(
			input({
				projects: [
					{ projectId: "crm-test", snapshot: snapshotOf(raw), problem: null },
				],
			}),
		);
		expect(out.proposals).toEqual([]);
		expect(byPhase(out.decisions, "F3").reason).toEqual({
			code: "depends-on-open-phase",
			params: { phase: "F2", status: "Todo" },
		});
	});

	test("unknown dependencies need a review, an empty list is checked", () => {
		const raw = demoWith((r) => {
			const f3 = r.plans[0]?.phases[2];
			if (f3) f3.dependsOn = null;
		});
		const out = decidePhases(
			input({
				projects: [
					{ projectId: "crm-test", snapshot: snapshotOf(raw), problem: null },
				],
			}),
		);
		const f3 = byPhase(out.decisions, "F3");
		expect([f3.decision, f3.reason.code]).toEqual([
			"needs-review",
			"depends-unknown",
		]);
	});

	test("an empty file list does not prove it may run beside other work", () => {
		const raw = demoWith((r) => {
			const f3 = r.plans[0]?.phases[2];
			if (f3) f3.files = [];
		});
		const out = decidePhases(
			input({
				projects: [
					{ projectId: "crm-test", snapshot: snapshotOf(raw), problem: null },
				],
			}),
		);
		const f3 = byPhase(out.decisions, "F3");
		expect([f3.decision, f3.reason.code]).toEqual([
			"needs-review",
			"files-unknown",
		]);
	});

	test("a planner that only watches offers a phase with unknown files and marks it unchecked", () => {
		const raw = demoWith((r) => {
			const f3 = r.plans[0]?.phases[2];
			if (f3) f3.files = [];
		});
		const out = decidePhases(
			input({
				projects: [
					{ projectId: "crm-test", snapshot: snapshotOf(raw), problem: null },
				],
				unknownFilesWait: false,
			}),
		);
		const f3 = byPhase(out.decisions, "F3");
		expect([f3.decision, f3.reason.code, f3.filesUnchecked]).toEqual([
			"start",
			"ready",
			true,
		]);
		expect(
			out.decisions.filter((d) => d.filesUnchecked).map((d) => d.phaseId),
		).toEqual(["F3"]);
	});

	test("a third phase in a plan with two live sessions waits", () => {
		const raw = demoWith((r) => {
			const plan = r.plans[0];
			if (!plan) return;
			plan.phases = [
				{
					id: "A",
					status: "In Progress",
					dependsOn: [],
					files: ["a.ts"],
					pr: null,
					work: "build",
				},
				{
					id: "B",
					status: "In Progress",
					dependsOn: [],
					files: ["b.ts"],
					pr: null,
					work: "build",
				},
				{
					id: "C",
					status: "Todo",
					dependsOn: [],
					files: ["c.ts"],
					pr: null,
					work: "none",
				},
			];
		});
		const sessions: LiveSession[] = ["A", "B"].map((phaseId) => ({
			projectId: "crm-test",
			planId: "P",
			phaseId,
			state: "working",
			agentAlive: true,
			owner: phaseId === "A" ? "manual" : "auto",
		}));
		const out = decidePhases(
			input({
				projects: [
					{ projectId: "crm-test", snapshot: snapshotOf(raw), problem: null },
				],
				sessions,
			}),
		);
		expect(byPhase(out.decisions, "C").reason.code).toBe("plan-limit-two-live");
		expect(byPhase(out.decisions, "A").group).toBe("running");
		expect(out.slots.used).toBe(1);
	});

	test("unlinked running work is linked first", () => {
		const raw = demoWith((r) => {
			const f3 = r.plans[0]?.phases[2];
			if (f3) {
				f3.status = "In Progress";
				f3.work = "build";
			}
		});
		const out = decidePhases(
			input({
				projects: [
					{ projectId: "crm-test", snapshot: snapshotOf(raw), problem: null },
				],
			}),
		);
		const f3 = byPhase(out.decisions, "F3");
		expect([f3.decision, f3.reason.code, f3.group]).toEqual([
			"resume",
			"existing-work-unlinked",
			"unattended",
		]);
	});

	test("an old measurement never justifies a start", () => {
		const late = NOON + 11 * 60_000;
		const out = decidePhases(
			input({
				now: late,
				projects: [
					{
						projectId: "crm-test",
						snapshot: snapshotOf(demo, late),
						problem: null,
					},
				],
			}),
		);
		expect(out.proposals).toEqual([]);
		expect(byPhase(out.decisions, "F3").reason.code).toBe("stale-measurement");
	});

	test("a failed source stops starts and says which", () => {
		const raw = demoWith((r) => {
			r.sources.linear = "failed";
		});
		const out = decidePhases(
			input({
				projects: [
					{ projectId: "crm-test", snapshot: snapshotOf(raw), problem: null },
				],
			}),
		);
		expect(byPhase(out.decisions, "F3").reason).toEqual({
			code: "source-missing",
			params: { source: "linear", problem: "source-failed" },
		});
	});

	test("a project that cannot be read keeps its known phases waiting with the reason", () => {
		const out = decidePhases(
			input({
				projects: [
					{
						projectId: "crm-test",
						snapshot: null,
						problem: {
							code: "invalid-schema",
							source: null,
							blocks: ["start", "resume", "reserve", "monitor"],
							measuredAt: null,
						},
						knownPhases: [{ planId: "P", phaseId: "F3" }],
					},
				],
			}),
		);
		expect(out.proposals).toEqual([]);
		expect(byPhase(out.decisions, "F3").reason).toEqual({
			code: "source-missing",
			params: { source: "snapshot", problem: "invalid-schema" },
		});
	});

	test("an emergency stop turns the start into a wait and shows what it would be", () => {
		const out = decidePhases(
			input({
				controls: {
					emergencyStop: true,
					newStartsPaused: false,
					pausedPlans: new Set(),
					priority: new Map(),
				},
			}),
		);
		const f3 = byPhase(out.decisions, "F3");
		expect([f3.decision, f3.reason.code, f3.wouldBe]).toEqual([
			"wait",
			"emergency-stop",
			"start",
		]);
		expect(out.proposals).toEqual([]);
	});

	test("a paused plan waits and new starts paused says so", () => {
		const paused = decidePhases(
			input({
				controls: {
					emergencyStop: false,
					newStartsPaused: false,
					pausedPlans: new Set(["crm-test/P"]),
					priority: new Map(),
				},
			}),
		);
		expect(byPhase(paused.decisions, "F3").reason.code).toBe("plan-paused");
		const noStarts = decidePhases(
			input({
				controls: {
					emergencyStop: false,
					newStartsPaused: true,
					pausedPlans: new Set(),
					priority: new Map(),
				},
			}),
		);
		expect(byPhase(noStarts.decisions, "F3").reason.code).toBe(
			"new-starts-paused",
		);
	});

	test("priority changes only the order of phases that may start", () => {
		const raw = demoWith((r) => {
			r.plans.push({
				id: "Q",
				status: "Todo",
				phases: [
					{
						id: "G1",
						status: "Todo",
						dependsOn: [],
						files: ["g.ts"],
						pr: null,
						work: "none",
					},
				],
			});
		});
		const projects = [
			{ projectId: "crm-test", snapshot: snapshotOf(raw), problem: null },
		];
		const plain = decidePhases(input({ projects }));
		expect(plain.proposals).toEqual(["crm-test/P/F3", "crm-test/Q/G1"]);
		const first = decidePhases(
			input({
				projects,
				controls: {
					emergencyStop: false,
					newStartsPaused: false,
					pausedPlans: new Set(),
					priority: new Map([
						["crm-test/Q/G1", 1],
						["crm-test/P/F2", 5],
					]),
				},
			}),
		);
		expect(first.proposals).toEqual(["crm-test/Q/G1", "crm-test/P/F3"]);
		expect(byPhase(first.decisions, "F2").reason.code).toBe("file-overlap");
	});

	test("capacity follows the band: full, repair only, and the place for finishing", () => {
		const usage = (percent: number) =>
			capacityFromWeeklyUsage(
				{ percent, fetchedAt: NOON, account: "a" },
				ASSIGNMENT_WEEKLY_USAGE_TABLE,
				NOON,
			);
		const full = decidePhases(input({ capacity: usage(96) }));
		expect(byPhase(full.decisions, "F3").reason.code).toBe("capacity-full");
		const repairOnly = decidePhases(input({ capacity: usage(91) }));
		expect(byPhase(repairOnly.decisions, "F3").reason.code).toBe(
			"capacity-repair-only",
		);
		const raw = demoWith((r) => {
			r.plans.push({
				id: "R",
				status: "Todo",
				phases: [
					{
						id: "X",
						status: "Todo",
						dependsOn: [],
						files: ["x.ts"],
						pr: null,
						work: "none",
						category: "repair",
					},
					{
						id: "Y",
						status: "Todo",
						dependsOn: [],
						files: ["y.ts"],
						pr: null,
						work: "none",
						category: "repair",
					},
				],
			});
			const f3 = r.plans[0]?.phases[2];
			if (f3) f3.files = ["inbox.ts"];
		});
		const held = decidePhases(
			input({
				capacity: usage(85),
				projects: [
					{ projectId: "crm-test", snapshot: snapshotOf(raw), problem: null },
				],
			}),
		);
		expect(held.proposals).toEqual(["crm-test/R/X"]);
		expect(byPhase(held.decisions, "Y").reason.params.heldForFinish).toBe(true);
		expect(held.slots.finishPlaceHeld).toBe(true);
	});

	test("an uncertain reservation keeps the phase taken, then needs a review", () => {
		const reservation: ReservationView = {
			projectId: "crm-test",
			planId: "P",
			phaseId: "F3",
			owner: "unknown",
			state: "uncertain",
			files: ["taal.ts"],
			category: "finish",
			uncertainSince: NOON - 10 * 60_000,
		};
		const early = decidePhases(input({ reservations: [reservation] }));
		expect(byPhase(early.decisions, "F3").decision).toBe("wait");
		expect(byPhase(early.decisions, "F3").reason.code).toBe("owner-unknown");
		const late = decidePhases(
			input({ reservations: [reservation], now: NOON + 25 * 60_000 }),
		);
		expect(byPhase(late.decisions, "F3").decision).toBe("needs-review");
	});

	test("two projects with the same phase id never mix", () => {
		const other = demoWith((r) => {
			r.projectId = "other";
		});
		const out = decidePhases(
			input({
				projects: [
					{ projectId: "crm-test", snapshot: snapshotOf(demo), problem: null },
					{ projectId: "other", snapshot: snapshotOf(other), problem: null },
				],
				reservations: [
					{
						projectId: "other",
						planId: "P",
						phaseId: "F3",
						owner: "auto",
						state: "active",
						files: ["taal.ts"],
						category: "finish",
						uncertainSince: null,
					},
				],
			}),
		);
		expect(out.proposals).toEqual(["crm-test/P/F3"]);
		expect(out.decisions.find((d) => d.key === "other/P/F3")?.reason.code).toBe(
			"running",
		);
	});
});

describe("compare with the voorman", () => {
	test("demo-001: the voorman picks nothing, the planner F3 because F3 shares no file", () => {
		const snapshot = snapshotOf(demo);
		const out = decidePhases(input());
		expect(compareWithLegacy(snapshot, out.decisions, out.proposals)).toEqual({
			projectId: "crm-test",
			legacyCandidate: null,
			legacyReason: "file_conflict",
			plannerCandidate: "crm-test/P/F3",
			agrees: false,
			decisiveRule: { code: "no-file-overlap", params: { phase: "F3" } },
		});
	});

	test("when the voorman picks a phase the planner blocks, its reason is the rule", () => {
		const raw = demoWith((r) => {
			r.legacy = { candidate: "F2", reason: "next_phase" };
		});
		const snapshot = snapshotOf(raw);
		const out = decidePhases(
			input({ projects: [{ projectId: "crm-test", snapshot, problem: null }] }),
		);
		expect(
			compareWithLegacy(snapshot, out.decisions, out.proposals)?.decisiveRule
				?.code,
		).toBe("file-overlap");
	});
});

describe("a project that says what it does not know", () => {
	const decided = (limits: Partial<DecideInput["limits"]> = {}) =>
		decidePhases(
			input({
				projects: [
					{
						projectId: "shop",
						snapshot: snapshotOf(unknownStatuses),
						problem: null,
					},
				],
				limits: { ...input().limits, maxLivePerPlan: 5, ...limits },
			}),
		);

	test("a phase without a status is done when its own file says so, or when its plan is done", () => {
		const { decisions } = decided();
		expect(byPhase(decisions, "SHOP-11").decision).toBe("done");
		expect(byPhase(decisions, "SHOP-31").decision).toBe("done");
	});

	test("a decision says where its plan and phase live", () => {
		const { decisions } = decided();
		expect(byPhase(decisions, "SHOP-13").about).toEqual({
			planTitle: null,
			planPath: "plans/261201-checkout/plan.md",
			phaseNumber: 3,
			phasePath: "plans/261201-checkout/phase-03-receipt.md",
			pullRequest: null,
			workspace: null,
		});
	});

	test("a phase that waited on a phase finished by its file is ready", () => {
		const { decisions, proposals } = decided();
		expect(byPhase(decisions, "SHOP-13")).toMatchObject({
			decision: "start",
			reason: { code: "ready" },
		});
		expect(proposals).toContain("shop/SHOP-10/SHOP-13");
	});

	test("a phase nobody knows the status of does not start, and what depends on it waits for a decision", () => {
		const { decisions, proposals } = decided();
		expect(byPhase(decisions, "SHOP-14")).toMatchObject({
			decision: "needs-review",
			reason: {
				code: "status-unknown",
				params: { of: "phase", fileStatus: "pending" },
			},
			nextAction: "decide",
			group: "queue",
		});
		expect(byPhase(decisions, "SHOP-18")).toMatchObject({
			decision: "needs-review",
			reason: { code: "depends-unknown", params: { phase: "SHOP-14" } },
		});
		expect(proposals).not.toContain("shop/SHOP-10/SHOP-14");
	});

	test("a plan nobody knows the status of does not count as approved", () => {
		expect(byPhase(decided().decisions, "SHOP-21")).toMatchObject({
			decision: "needs-review",
			reason: { code: "status-unknown", params: { of: "plan" } },
		});
	});

	test("a session on the plan makes the phase running and fills a place of the plan", () => {
		expect(byPhase(decided().decisions, "SHOP-12")).toMatchObject({
			decision: "wait",
			reason: { code: "running", params: { owner: null } },
			group: "running",
		});
		expect(
			byPhase(decided({ maxLivePerPlan: 1 }).decisions, "SHOP-13"),
		).toMatchObject({
			decision: "wait",
			reason: { code: "plan-limit-two-live" },
		});
	});

	test("work on a branch without a session is unattended work to resume, never a new start", () => {
		expect(byPhase(decided().decisions, "SHOP-15")).toMatchObject({
			decision: "resume",
			group: "unattended",
		});
	});

	test("a file list with a route in it is unknown, so the phase does not run beside other work", () => {
		const { decisions } = decided();
		expect(byPhase(decisions, "SHOP-17").files).toBeNull();
		expect(byPhase(decisions, "SHOP-17")).toMatchObject({
			decision: "needs-review",
			reason: { code: "depends-unknown" },
		});
	});
});
