import { expect, test } from "bun:test";
import { keepWithinProject } from "./keepWithinProject";

test("the last answer stays only for the same project", () => {
	const keep = keepWithinProject("project-b");
	expect(keep("b data", { queryKey: ["plans", "host", "project-b"] })).toBe(
		"b data",
	);
	expect(
		keep("a data", { queryKey: ["plans", "host", "project-a"] }),
	).toBeUndefined();
	expect(keep("a data", undefined)).toBeUndefined();
});
