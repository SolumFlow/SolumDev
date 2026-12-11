import { describe, expect, test } from "bun:test";
import type { PlanStatusKind } from "../planStatus";
import {
	nextPlanSort,
	type SortablePlan,
	sortAndGroupPlans,
	sortPlans,
} from "./sortAndGroupPlans";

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

describe("sortAndGroupPlans", () => {
	test("groups by status in status order, with finished plans last", () => {
		const groups = sortAndGroupPlans(
			[CHARLIE, ALPHA, DELTA, BRAVO, entry("Echo", "running", 0, 1, 1)],
			{ column: "plan", direction: "asc" },
			"status",
		);
		expect(groups.map((group) => group.key)).toEqual([
			"you",
			"running",
			"later",
			"done",
		]);
		expect(titles(groups[1]?.entries ?? [])).toEqual(["Alpha", "Echo"]);
	});

	test("one group without grouping, none when there are no plans", () => {
		expect(
			sortAndGroupPlans(ALL, undefined, "none").map((group) => group.key),
		).toEqual(["all"]);
		expect(sortAndGroupPlans([], undefined, "none")).toEqual([]);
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
		);
		expect(groups.map((group) => group.key)).toEqual([
			"branch",
			"main",
			"unknown",
		]);
		expect(titles(groups[1]?.entries ?? [])).toEqual(["Alpha", "Delta"]);
	});
});
