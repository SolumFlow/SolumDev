import { expect, test } from "bun:test";
import { dateAfterMonths } from "./dateAfterMonths";

test("a date some months on stays in the month that was asked for", () => {
	expect(dateAfterMonths(new Date(2026, 11, 19, 23).getTime(), 1)).toBe(
		"2027-01-19",
	);
	expect(dateAfterMonths(new Date(2027, 0, 31).getTime(), 1)).toBe(
		"2027-02-28",
	);
});
