import { expect, test } from "bun:test";
import { checkSummary } from "./checkSummary";

const empty = {
	release: [],
	cleanedUp: [],
	night: [],
	checks: [],
	merged: [],
	plans: [],
	decisions: [],
};

const run = (
	name: string,
	outcome: "passed" | "failed" | "cancelled" | "unknown",
	minutes: number | null,
	pr: number | null = null,
) => ({
	name,
	branch: "example/branch",
	pr,
	outcome,
	minutes,
	computer: "build server",
	log: null,
});

const FIFTY = [
	run("ci", "failed", 58, 12),
	run("ci", "failed", 32, 14),
	...Array.from({ length: 40 }, () => run("ci", "unknown", null)),
	...Array.from({ length: 6 }, () => run("e2e", "unknown", 40)),
	...Array.from({ length: 2 }, () => run("typecheck", "passed", 3)),
];

test("a report without checks has no summary", () => {
	expect(checkSummary(empty)).toBeNull();
});

test("without totals the rows are counted, and the summary says so", () => {
	const summary = checkSummary({ ...empty, checks: FIFTY });
	expect(summary).toMatchObject({
		ran: 50,
		failed: 2,
		passed: 2,
		cancelled: 0,
		unknown: 46,
		counted: "rows",
		listed: 50,
		names: ["ci", "e2e", "typecheck"],
	});
	expect(summary?.red.map((row) => row.pr)).toEqual([12, 14]);
	expect(summary?.averageMinutes).toBeCloseTo((58 + 32 + 6 * 40 + 2 * 3) / 10);
});

test("the writer's totals win over the rows, and the rest has no outcome", () => {
	const summary = checkSummary({
		...empty,
		checks: FIFTY,
		checkTotals: { ran: 86, passed: 5, failed: 2, cancelled: 0 },
	});
	expect(summary).toMatchObject({
		ran: 86,
		failed: 2,
		passed: 5,
		unknown: 79,
		averageMinutes: null,
		counted: "totals",
		listed: 50,
	});
	expect(summary?.red).toHaveLength(2);
});

test("totals that do not add up never give a negative number", () => {
	expect(
		checkSummary({
			...empty,
			checkTotals: { ran: 3, passed: 3, failed: 2, cancelled: 0 },
		})?.unknown,
	).toBe(0);
});
