import { expect, test } from "bun:test";
import { DECISIONS } from "./proposal-schema";
import { mayDecide, proposalState } from "./proposal-transitions";

test("an open proposal takes every choice and a discussed one takes the final ones", () => {
	const allowed = (from: Parameters<typeof mayDecide>[0]) =>
		DECISIONS.filter((to) => mayDecide(from, to));

	expect(allowed("open")).toEqual(["plan", "later", "decline", "discuss"]);
	expect(allowed("discuss")).toEqual(["plan", "later", "decline"]);
	expect(allowed("later")).toEqual([]);
	expect(allowed("decline")).toEqual([]);
	expect(allowed("plan")).toEqual([]);
});

test("a parked proposal opens on its date, and a written condition waits for the source", () => {
	const parked = { decision: "later" as const, revisitAt: "2027-01-19" };

	expect(proposalState(parked, "2027-01-18")).toBe("later");
	expect(proposalState(parked, "2027-01-19")).toBe("open");
	expect(proposalState({ decision: "later" }, "2030-01-01")).toBe("later");
});
