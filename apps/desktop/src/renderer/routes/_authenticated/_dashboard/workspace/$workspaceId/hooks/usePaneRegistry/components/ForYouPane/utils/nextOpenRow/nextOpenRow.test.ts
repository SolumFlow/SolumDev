import { describe, expect, test } from "bun:test";
import { nextOpenRow } from "./nextOpenRow";

describe("nextOpenRow", () => {
	test("the first row opens when the list fills", () => {
		expect(nextOpenRow([], null, ["a", "b"])).toBe("a");
	});

	test("a newer row on top does not take over", () => {
		expect(nextOpenRow(["a", "b"], "a", ["new", "a", "b"])).toBe("a");
	});

	test("the row under an answered one opens", () => {
		expect(nextOpenRow(["a", "b", "c"], "b", ["a", "c"])).toBe("c");
		expect(nextOpenRow(["a", "b"], "b", ["a"])).toBe("a");
		expect(nextOpenRow(["a"], "a", [])).toBeNull();
	});

	test("closed on purpose stays closed", () => {
		expect(nextOpenRow(["a", "b"], null, ["a"])).toBeNull();
	});
});
