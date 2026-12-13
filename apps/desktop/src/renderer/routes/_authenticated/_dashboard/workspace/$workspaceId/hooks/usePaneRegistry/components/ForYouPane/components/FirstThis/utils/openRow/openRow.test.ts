import { describe, expect, test } from "bun:test";
import { AUTO_OPEN, openRowId, rowsInView } from "./openRow";

describe("openRowId", () => {
	test("a single thing opens by itself, several stay closed", () => {
		expect(openRowId(AUTO_OPEN, ["a"], [])).toBe("a");
		expect(openRowId(AUTO_OPEN, ["a", "b"], [])).toBeNull();
		expect(openRowId(AUTO_OPEN, [], ["later"])).toBeNull();
	});

	test("the chosen row stays open, also when it comes later", () => {
		expect(openRowId({ kind: "row", id: "b" }, ["a", "b"], [])).toBe("b");
		expect(openRowId({ kind: "row", id: "l" }, ["a"], ["l"])).toBe("l");
	});

	test("after an answer the next row opens", () => {
		expect(openRowId({ kind: "row", id: "gone" }, ["b", "c"], [])).toBe("b");
		expect(openRowId({ kind: "row", id: "gone" }, [], ["l"])).toBeNull();
	});

	test("closed on purpose stays closed", () => {
		expect(openRowId({ kind: "none" }, ["a"], [])).toBeNull();
	});
});

describe("rowsInView", () => {
	const rows = ["a", "b", "c", "d", "e"].map((id) => ({ id }));

	test("shows the first three until asked for all", () => {
		expect(rowsInView(rows, null, false, 3).map((row) => row.id)).toEqual([
			"a",
			"b",
			"c",
		]);
		expect(rowsInView(rows, null, true, 3)).toHaveLength(5);
	});

	test("shows all when the open row is further down", () => {
		expect(rowsInView(rows, "e", false, 3)).toHaveLength(5);
		expect(rowsInView(rows, "b", false, 3)).toHaveLength(3);
	});
});
