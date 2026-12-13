import { describe, expect, test } from "bun:test";
import type {
	PlannerBoardData,
	PlannerPhase,
} from "../../hooks/usePlannerBoard";
import {
	awaitsOwnRound,
	holdsStarts,
	phaseRef,
	plannerConditionOf,
	plannerLists,
	plannerNotesOf,
	plannerProjectsOf,
} from "./plannerLists";

const NOW = 1_800_000_000_000;

function phase(
	plan: string,
	n: number,
	over: Partial<PlannerPhase> = {},
): PlannerPhase {
	return {
		key: `shop/${plan}/F${n}`,
		projectId: "shop",
		planId: plan,
		phaseId: `F${n}`,
		decision: "wait",
		reason: { code: "depends-on-open-phase", params: { phase: n - 1 } },
		wouldBe: null,
		source: "snapshot",
		measuredAt: NOW,
		owner: null,
		nextAction: "wait-for-phase",
		nextCheckAt: NOW,
		group: "queue",
		order: null,
		category: "normal",
		filesUnchecked: false,
		about: {
			planTitle: null,
			planPath: `plans/${plan}/plan.md`,
			phaseNumber: n,
			phasePath: `plans/${plan}/phase-0${n}.md`,
			pullRequest: null,
			workspace: null,
		},
		previous: null,
		decidedAt: NOW,
		changedAt: NOW,
		...over,
	};
}

const ready = (plan: string, n: number, order: number) =>
	phase(plan, n, {
		decision: "start",
		reason: { code: "ready", params: { category: "normal" } },
		nextAction: "register-assignment",
		order,
	});

const filesUnknown = (plan: string, n: number, order: number) =>
	phase(plan, n, {
		decision: "needs-review",
		reason: { code: "files-unknown", params: { file: null } },
		nextAction: "decide",
		order,
	});

const keys = (phases: PlannerPhase[]) => phases.map((item) => item.key);

describe("plannerLists", () => {
	test("a plan shows its first waiting phase; the later ones are counted", () => {
		const lists = plannerLists(
			[phase("returns", 4), phase("returns", 2), phase("returns", 3)],
			new Set(),
		);
		expect(keys(lists.queue)).toEqual(["shop/returns/F2"]);
		expect(lists.later).toBe(2);
	});

	test("what the planner would start comes first, in its order", () => {
		const lists = plannerLists(
			[phase("returns", 2), ready("checkout", 3, 2), ready("search", 1, 1)],
			new Set(),
		);
		expect(keys(lists.queue)).toEqual([
			"shop/search/F1",
			"shop/checkout/F3",
			"shop/returns/F2",
		]);
		expect(lists.startable).toBe(2);
	});

	test("a phase the app shows under running now or under waiting on you stays out, and the next of its plan takes its place", () => {
		const lists = plannerLists(
			[phase("returns", 2), phase("returns", 3)],
			new Set([phaseRef("returns", 2)]),
		);
		expect(keys(lists.queue)).toEqual(["shop/returns/F3"]);
		expect(lists.later).toBe(0);
	});

	test("what needs the user is one group per reason, not one line per phase", () => {
		const lists = plannerLists(
			[
				filesUnknown("checkout", 1, 1),
				filesUnknown("search", 1, 2),
				phase("returns", 1, {
					reason: { code: "plan-paused", params: {} },
					nextAction: "resume-plan",
				}),
			],
			new Set(),
		);
		expect(lists.queue).toEqual([]);
		expect(
			lists.unattended.map((group) => [group.code, keys(group.phases)]),
		).toEqual([
			["files-unknown", ["shop/checkout/F1", "shop/search/F1"]],
			["plan-paused", ["shop/returns/F1"]],
		]);
	});

	test("work the planner sees a pull request for is listed, also behind an earlier phase", () => {
		const inReview = phase("returns", 3, {
			group: "running",
			reason: { code: "in-review", params: { pr: 12 } },
			nextAction: "wait-for-review",
		});
		const lists = plannerLists([phase("returns", 2), inReview], new Set());
		expect(keys(lists.queue)).toEqual(["shop/returns/F3", "shop/returns/F2"]);
	});

	test("a finished phase is on no list", () => {
		const done = phase("returns", 1, { group: "done", decision: "done" });
		expect(plannerLists([done], new Set()).queue).toEqual([]);
	});
});

const board = (over: Partial<PlannerBoardData> = {}) =>
	({
		mode: "read-only",
		simulation: false,
		projectIds: ["shop"],
		hostProjects: { shop: "host-1" },
		watchdog: null,
		schema: { found: 2, expected: 2, fit: "ok" },
		coordinator: { running: true, heartbeatAt: NOW },
		problem: null,
		rounds: { lastAt: NOW, lastOkAt: NOW, fresh: true },
		controls: {
			emergencyStop: false,
			newStartsPaused: false,
			pausedPlans: [],
			priorities: [],
		},
		projects: [
			{
				projectId: "shop",
				snapshotId: "s1",
				measuredAt: NOW,
				readAt: NOW,
				problem: null,
				problems: [],
				comparison: null,
			},
		],
		...over,
	}) as unknown as PlannerBoardData;

const withProblems = (
	problems: { code: string; blocks: string[]; count?: number }[],
) =>
	board({
		projects: [
			{
				projectId: "shop",
				snapshotId: "s1",
				measuredAt: NOW - 60_000,
				readAt: NOW,
				problem: null,
				problems: problems.map((problem) => ({
					source: "producer",
					measuredAt: NOW,
					...problem,
				})),
				comparison: null,
			},
		],
	} as unknown as Partial<PlannerBoardData>);

const SHOP = new Set(["shop"]);

describe("plannerProjectsOf", () => {
	test("the pane's project is the planner project the host linked to it", () => {
		expect([...plannerProjectsOf(board(), "host-1")]).toEqual(["shop"]);
		expect([...plannerProjectsOf(board(), "host-2")]).toEqual([]);
	});

	test("a simulation shows its example projects in every pane", () => {
		const simulation = board({ simulation: true, hostProjects: {} });
		expect([...plannerProjectsOf(simulation, "host-2")]).toEqual(["shop"]);
	});
});

describe("plannerConditionOf", () => {
	test("fresh data and a running planner hold nothing back", () => {
		expect(plannerConditionOf(board(), SHOP)).toBeNull();
		expect(holdsStarts(null)).toBe(false);
	});

	test("a planner whose coordinator stopped is silent, and that goes before anything else", () => {
		const silent = plannerConditionOf(
			board({
				coordinator: { running: false, heartbeatAt: NOW - 1 },
				controls: { emergencyStop: true },
			} as unknown as Partial<PlannerBoardData>),
			SHOP,
		);
		expect(silent).toEqual({
			kind: "silent",
			since: NOW - 1,
			missedRounds: null,
		});
		expect(holdsStarts(silent)).toBe(true);
	});

	test("an order from before the running planner's own round holds the starts back, also when a project has a problem", () => {
		const behind = plannerConditionOf(
			{
				...withProblems([{ code: "untrusted-version", blocks: ["start"] }]),
				rounds: { lastAt: NOW, lastOkAt: NOW - 9, fresh: false },
			} as unknown as PlannerBoardData,
			SHOP,
		);
		expect(behind).toEqual({
			kind: "behind",
			lastOkAt: NOW - 9,
			problem: null,
		});
		expect(holdsStarts(behind)).toBe(true);
	});

	test("the pane waits for the first round of a planner that runs, not for one that could not start", () => {
		const waiting = {
			...board(),
			rounds: { lastAt: null, lastOkAt: null, fresh: false },
		} as unknown as PlannerBoardData;
		expect(awaitsOwnRound(waiting)).toBe(true);
		expect(awaitsOwnRound({ ...waiting, problem: "no lease" })).toBe(false);
		expect(awaitsOwnRound(board())).toBe(false);
	});

	test("a host from before the board said whether its order is fresh is taken at its word", () => {
		const older = {
			...board(),
			rounds: { lastAt: NOW, lastOkAt: NOW },
			hostProjects: undefined,
		} as unknown as PlannerBoardData;
		expect(plannerConditionOf(older, SHOP)).toBeNull();
		expect([...plannerProjectsOf(older, "host-1")]).toEqual([]);
	});

	test("a version nobody trusted is named before old data", () => {
		const condition = plannerConditionOf(
			withProblems([
				{ code: "timeout", blocks: ["start"] },
				{ code: "untrusted-version", blocks: ["start", "resume"] },
			]),
			SHOP,
		);
		expect(condition).toEqual({ kind: "untrusted", projectId: "shop" });
	});

	test("a failed read leaves the last answer with its own time, and rows offer no start", () => {
		const condition = plannerConditionOf(
			withProblems([{ code: "timeout", blocks: ["start", "resume"] }]),
			SHOP,
		);
		expect(condition).toEqual({
			kind: "old-data",
			projectId: "shop",
			code: "timeout",
			measuredAt: NOW - 60_000,
		});
		expect(holdsStarts(condition)).toBe(true);
	});

	test("what a project cannot tell without blocking a start is a note, not a condition", () => {
		const quiet = withProblems([
			{ code: "pull-requests-unwatched", blocks: ["monitor"], count: 27 },
		]);
		expect(plannerConditionOf(quiet, SHOP)).toBeNull();
		expect(plannerNotesOf(quiet, SHOP)).toEqual([
			{ projectId: "shop", code: "pull-requests-unwatched", count: 27 },
		]);
	});

	test("the problem of another project says nothing about this pane", () => {
		const other = withProblems([{ code: "timeout", blocks: ["start"] }]);
		expect(plannerConditionOf(other, new Set(["blog"]))).toBeNull();
	});

	test("an emergency stop that is still on is shown, and off there is nothing to show", () => {
		const stopped = board({
			controls: { emergencyStop: true, newStartsPaused: true },
		} as unknown as Partial<PlannerBoardData>);
		expect(plannerConditionOf(stopped, SHOP)).toEqual({
			kind: "emergency-stop",
		});
		expect(plannerConditionOf(board({ mode: "off" }), SHOP)).toBeNull();
	});
});
