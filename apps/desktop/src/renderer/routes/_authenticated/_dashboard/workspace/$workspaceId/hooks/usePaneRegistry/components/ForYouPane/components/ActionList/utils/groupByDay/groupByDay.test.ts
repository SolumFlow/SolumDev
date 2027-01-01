import { describe, expect, test } from "bun:test";
import { groupByDay } from "./groupByDay";

const at = (day: number, hour: number) =>
	new Date(2026, 11, day, hour).getTime();
const days = (now: number, times: number[]) =>
	groupByDay(times, (time) => time, now).map((group) => [
		group.day,
		group.items.length,
	]);

describe("groupByDay", () => {
	test("splits by calendar day, not by hours ago", () => {
		// 17 December 2026 is a Thursday.
		expect(
			days(at(17, 9), [
				at(17, 8),
				at(16, 23),
				at(16, 1),
				at(14, 0),
				at(13, 23),
			]),
		).toEqual([
			["today", 1],
			["yesterday", 2],
			["this-week", 1],
			["older", 1],
		]);
	});

	test("on Monday the days before yesterday are older", () => {
		expect(days(at(14, 9), [at(13, 12), at(12, 12)])).toEqual([
			["yesterday", 1],
			["older", 1],
		]);
	});
});
