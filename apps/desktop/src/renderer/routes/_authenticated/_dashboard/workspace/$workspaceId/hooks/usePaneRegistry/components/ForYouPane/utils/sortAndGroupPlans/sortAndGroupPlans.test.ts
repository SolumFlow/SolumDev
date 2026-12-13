import { describe, expect, test } from "bun:test";
import type { PlanStatusKind } from "../planStatus";
import {
	nextPlanSort,
	planTurn,
	type SortablePlan,
	sortAndGroupPlans,
	sortPlans,
} from "./sortAndGroupPlans";

const DAY = 24 * 60 * 60_000;
const NOW = 100 * DAY;

function entry(
	title: string,
	kind: PlanStatusKind,
	done: number,
	total: number,
	updatedAt: number | null,
): SortablePlan {
	return {
		model: {
			plan: { key: title.toLowerCase(), title },
			doneCount: done,
			phases: Array.from({ length: total }),
		},
		status: { kind, updatedAt },
	};
}

const ALPHA = entry("Alpha", "running", 1, 4, 300);
const BRAVO = entry("bravo", "you", 3, 4, 100);
const CHARLIE = entry("Charlie", "done", 2, 2, 200);
const DELTA = entry("Delta", "later", 0, 3, null);
const ALL = [ALPHA, BRAVO, CHARLIE, DELTA];

const titles = (entries: SortablePlan[]) =>
	entries.map((item) => item.model.plan.title);

describe("sortPlans", () => {
	test("keeps the model's order without a sort", () => {
		expect(titles(sortPlans(ALL, undefined))).toEqual(titles(ALL));
	});

	test.each([
		["plan", ["Alpha", "bravo", "Charlie", "Delta"]],
		["status", ["bravo", "Alpha", "Delta", "Charlie"]],
		["phases", ["Delta", "Alpha", "bravo", "Charlie"]],
		["updated", ["Delta", "bravo", "Charlie", "Alpha"]],
	] as const)("sorts on %s both ways", (column, ascending) => {
		expect(titles(sortPlans(ALL, { column, direction: "asc" }))).toEqual([
			...ascending,
		]);
		expect(titles(sortPlans(ALL, { column, direction: "desc" }))).toEqual(
			[...ascending].reverse(),
		);
	});
});

describe("planTurn", () => {
	const turn = (kind: PlanStatusKind, updatedAt: number | null = NOW) =>
		planTurn({ kind, updatedAt }, NOW);

	test("a plan with something for the user is the user's, whatever else runs", () => {
		expect(turn("you")).toBe("you");
	});

	test("a session or a check moves it; the voorman's queue comes next", () => {
		expect(turn("running")).toBe("moving");
		expect(turn("check")).toBe("moving");
		expect(turn("queued")).toBe("next");
	});

	test("two days without word turns idle into silent, also for a plan that never started", () => {
		expect(turn("paused")).toBe("idle");
		expect(turn("stuck")).toBe("silent");
		expect(turn("later", NOW - DAY)).toBe("idle");
		expect(turn("later", NOW - 3 * DAY)).toBe("silent");
		expect(turn("later", null)).toBe("silent");
	});

	test("done is done, cleaned up or not", () => {
		expect(turn("done")).toBe("finished");
		expect(turn("done-open")).toBe("finished");
	});
});

describe("sortAndGroupPlans", () => {
	test("groups by whose turn it is, with finished plans last", () => {
		const groups = sortAndGroupPlans(
			[
				CHARLIE,
				ALPHA,
				DELTA,
				BRAVO,
				entry("Echo", "check", 0, 1, 1),
				entry("Foxtrot", "paused", 1, 2, NOW - DAY),
				entry("Golf", "queued", 0, 2, NOW),
			],
			{ column: "plan", direction: "asc" },
			"status",
			NOW,
		);
		expect(groups.map((group) => group.key)).toEqual([
			"you",
			"moving",
			"next",
			"idle",
			"silent",
			"finished",
		]);
		expect(titles(groups[1]?.entries ?? [])).toEqual(["Alpha", "Echo"]);
		expect(titles(groups[4]?.entries ?? [])).toEqual(["Delta"]);
	});

	test("one group without grouping, none when there are no plans", () => {
		expect(
			sortAndGroupPlans(ALL, undefined, "none", NOW).map((group) => group.key),
		).toEqual(["all"]);
		expect(sortAndGroupPlans([], undefined, "none", NOW)).toEqual([]);
	});
});

describe("nextPlanSort", () => {
	test("a new column starts A to Z, time starts newest first, the same column flips", () => {
		expect(nextPlanSort(undefined, "plan")).toEqual({
			column: "plan",
			direction: "asc",
		});
		expect(nextPlanSort(undefined, "updated").direction).toBe("desc");
		expect(
			nextPlanSort({ column: "plan", direction: "asc" }, "plan").direction,
		).toBe("desc");
	});
});

describe("grouping by where the work is", () => {
	test("own branch, dev, main, then plans without a known place", () => {
		const at = (item: SortablePlan, where: "branch" | "dev" | "main") => ({
			...item,
			model: {
				...item.model,
				plan: { ...item.model.plan, location: { where } },
			},
		});
		const groups = sortAndGroupPlans(
			[at(ALPHA, "main"), at(BRAVO, "branch"), CHARLIE, at(DELTA, "main")],
			undefined,
			"where",
			NOW,
		);
		expect(groups.map((group) => group.key)).toEqual([
			"branch",
			"main",
			"unknown",
		]);
		expect(titles(groups[1]?.entries ?? [])).toEqual(["Alpha", "Delta"]);
	});
});
