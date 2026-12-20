import { expect, test } from "bun:test";
import { shortEffort } from "./shortEffort";

test("only a size word at the start becomes the hint", () => {
	expect(shortEffort("Small. One rule changes.")).toBe("small");
	expect(
		shortEffort("Two weeks of work on the list and the rights"),
	).toBeNull();
});
