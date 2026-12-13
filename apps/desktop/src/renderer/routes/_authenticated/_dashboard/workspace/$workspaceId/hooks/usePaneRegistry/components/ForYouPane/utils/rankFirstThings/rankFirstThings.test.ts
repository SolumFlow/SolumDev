import { describe, expect, test } from "bun:test";
import { rankFirstThings } from "./rankFirstThings";

const item = (
	id: string,
	extra: Partial<Parameters<typeof rankFirstThings>[0][number]> = {},
) => ({
	id,
	due: null,
	blocks: 0,
	minutes: null,
	createdAt: 0,
	...extra,
});

describe("rankFirstThings", () => {
	test("a due date beats phases held back, which beat speed, which beats age", () => {
		const ranked = rankFirstThings([
			item("old", { createdAt: 1 }),
			item("quick", { minutes: 2, createdAt: 5 }),
			item("blocks", { blocks: 3, minutes: 60 }),
			item("due", { due: "2026-12-20" }),
			item("older", { createdAt: 0 }),
		]);
		expect(ranked.map((entry) => entry.id)).toEqual([
			"due",
			"blocks",
			"quick",
			"older",
			"old",
		]);
	});

	test("keeps every candidate, so no count can differ from the list", () => {
		expect(
			rankFirstThings(["a", "b", "c", "d"].map((id) => item(id))),
		).toHaveLength(4);
	});
});
