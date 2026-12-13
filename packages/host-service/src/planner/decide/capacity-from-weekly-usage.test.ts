import { describe, expect, test } from "bun:test";
import {
	type AllowedWork,
	ASSIGNMENT_WEEKLY_USAGE_TABLE,
	capacityFromWeeklyUsage,
	DEFAULT_WEEKLY_USAGE_TABLE,
	weeklyLimitsFrom,
} from "./capacity-from-weekly-usage";

const NOW = Date.parse("2026-12-13T12:00:00Z");
const at = (percent: number, ageMs = 60_000) => ({
	percent,
	fetchedAt: NOW - ageMs,
	account: "default",
});

describe("capacity from weekly usage", () => {
	test("the default follows the voorman's 98,99,100", () => {
		expect(weeklyLimitsFrom("98,99,100")).toEqual(
			DEFAULT_WEEKLY_USAGE_TABLE.limits,
		);
		const cases: [number, number, AllowedWork][] = [
			[59.9, 5, "normal"],
			[60, 3, "normal"],
			[97.9, 3, "normal"],
			[98, 2, "repair-and-small"],
			[98.9, 2, "repair-and-small"],
			[99, 1, "repair-only"],
			[99.9, 1, "repair-only"],
			[100, 0, "none"],
		];
		for (const [percent, most, allowed] of cases) {
			const verdict = capacityFromWeeklyUsage(
				at(percent),
				DEFAULT_WEEKLY_USAGE_TABLE,
				NOW,
			);
			expect([percent, verdict.most, verdict.allowed]).toEqual([
				percent,
				most,
				allowed,
			]);
		}
	});

	test("the table of the assignment stays a regression case", () => {
		expect(weeklyLimitsFrom("60,80,90,95")).toEqual(
			ASSIGNMENT_WEEKLY_USAGE_TABLE.limits,
		);
		const cases: [number, number, AllowedWork][] = [
			[59.9, 5, "normal"],
			[60, 3, "normal"],
			[79.9, 3, "normal"],
			[80, 2, "repair-and-small"],
			[89.9, 2, "repair-and-small"],
			[90, 1, "repair-only"],
			[94.9, 1, "repair-only"],
			[95, 0, "none"],
		];
		for (const [percent, most, allowed] of cases) {
			const verdict = capacityFromWeeklyUsage(
				at(percent),
				ASSIGNMENT_WEEKLY_USAGE_TABLE,
				NOW,
			);
			expect([percent, verdict.most, verdict.allowed]).toEqual([
				percent,
				most,
				allowed,
			]);
		}
	});

	test("unknown usage gives two and keeps every other rule", () => {
		for (const table of [
			DEFAULT_WEEKLY_USAGE_TABLE,
			ASSIGNMENT_WEEKLY_USAGE_TABLE,
		]) {
			const none = capacityFromWeeklyUsage(null, table, NOW);
			expect([none.most, none.unknown]).toEqual([2, true]);
			const unknownPercent = capacityFromWeeklyUsage(
				{ percent: null, fetchedAt: NOW, account: null },
				table,
				NOW,
			);
			expect(unknownPercent.most).toBe(2);
		}
	});

	test("a reading of thirty minutes or older counts as unknown", () => {
		const old = capacityFromWeeklyUsage(
			at(10, 30 * 60_000),
			DEFAULT_WEEKLY_USAGE_TABLE,
			NOW,
		);
		expect([old.most, old.unknown]).toEqual([2, true]);
		const young = capacityFromWeeklyUsage(
			at(10, 30 * 60_000 - 1),
			DEFAULT_WEEKLY_USAGE_TABLE,
			NOW,
		);
		expect([young.most, young.unknown]).toEqual([5, false]);
	});

	test("a reading from the future counts as unknown", () => {
		const future = capacityFromWeeklyUsage(
			at(10, -60_000),
			DEFAULT_WEEKLY_USAGE_TABLE,
			NOW,
		);
		expect(future.unknown).toBe(true);
	});

	test("a setting that is not rising is refused", () => {
		expect(weeklyLimitsFrom("90,80,95")).toBeNull();
		expect(weeklyLimitsFrom("80")).toBeNull();
	});
});
