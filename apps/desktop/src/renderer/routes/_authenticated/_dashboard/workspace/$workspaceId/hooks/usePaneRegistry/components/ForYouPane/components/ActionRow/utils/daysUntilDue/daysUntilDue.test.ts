import { expect, test } from "bun:test";
import { daysUntilDue } from "./daysUntilDue";

const NOW = new Date(2026, 11, 31, 23, 30).getTime();

test("counts calendar days to the due date", () => {
	expect(daysUntilDue("2026-12-31", NOW)).toBe(0);
	expect(daysUntilDue("2027-01-01", NOW)).toBe(1);
	expect(daysUntilDue("2026-12-29", NOW)).toBe(-2);
	expect(daysUntilDue("soon", NOW)).toBeNull();
	expect(daysUntilDue(null, NOW)).toBeNull();
});
