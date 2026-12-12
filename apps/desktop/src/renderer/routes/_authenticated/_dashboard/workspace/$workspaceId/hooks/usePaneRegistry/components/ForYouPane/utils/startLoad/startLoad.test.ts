import { describe, expect, test } from "bun:test";
import { startLoad } from "./startLoad";

const calm = { freeMemoryPercent: 60, loadAverage15m: 4, cpuCoreCount: 16 };

describe("startLoad", () => {
	test("a calm Mac with few working sessions is under the limit", () => {
		expect(startLoad(2, calm).overLimit).toBe(false);
	});

	test("five working sessions reach the voorman's limit", () => {
		const load = startLoad(5, calm);
		expect(load.tooManySessions).toBe(true);
		expect(load.overLimit).toBe(true);
	});

	test("15% free memory or less is over the limit", () => {
		expect(startLoad(0, { ...calm, freeMemoryPercent: 15 }).lowMemory).toBe(
			true,
		);
		expect(startLoad(0, { ...calm, freeMemoryPercent: 16 }).lowMemory).toBe(
			false,
		);
	});

	test("a 15-minute load of 1.5 per core or more is over the limit", () => {
		expect(startLoad(0, { ...calm, loadAverage15m: 24 }).highLoad).toBe(true);
		expect(startLoad(0, { ...calm, loadAverage15m: 23.9 }).highLoad).toBe(
			false,
		);
	});

	test("an unknown machine load only counts the sessions", () => {
		const load = startLoad(1, null);
		expect(load.overLimit).toBe(false);
		expect(load.machine).toBeNull();
	});
});
