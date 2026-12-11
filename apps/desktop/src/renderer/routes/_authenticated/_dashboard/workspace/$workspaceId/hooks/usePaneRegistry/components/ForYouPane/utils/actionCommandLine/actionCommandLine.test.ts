import { describe, expect, test } from "bun:test";
import { actionCommandLine } from "./actionCommandLine";

describe("actionCommandLine", () => {
	test("reports the command's own exit code after it, also for a chain", () => {
		expect(actionCommandLine("  bun run build && npm publish\n", "a-1")).toBe(
			"bun run build && npm publish; paradev actions ran a-1 --exit $?",
		);
	});
});
