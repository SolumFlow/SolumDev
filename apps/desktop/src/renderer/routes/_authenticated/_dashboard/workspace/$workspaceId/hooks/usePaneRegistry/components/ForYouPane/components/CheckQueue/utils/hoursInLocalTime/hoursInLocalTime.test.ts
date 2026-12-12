import { expect, test } from "bun:test";
import { wallClockToday } from "./hoursInLocalTime";

test("a clock time in another zone becomes the same moment everywhere", () => {
	const now = Date.UTC(2026, 11, 12, 11, 0);
	expect(wallClockToday("23:00", "Europe/Amsterdam", now)).toBe(
		Date.UTC(2026, 11, 12, 22, 0),
	);
	expect(wallClockToday("07:00", "America/Asuncion", now)).toBe(
		Date.UTC(2026, 11, 12, 10, 0),
	);
});

test("an unknown zone or a broken time gives nothing", () => {
	expect(wallClockToday("23:00", "Nowhere/City", 0)).toBeNull();
	expect(wallClockToday("late", "Europe/Amsterdam", 0)).toBeNull();
});
