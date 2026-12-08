import { describe, expect, it } from "bun:test";
import { getTerminalName } from "./terminalName";

describe("getTerminalName", () => {
	it("drops the agent's state mark so the name stays still while it works", () => {
		for (const runtimeTitle of ["✳ Hoi groet", "◐ Hoi groet", "◑ Hoi groet"]) {
			expect(getTerminalName({ runtimeTitle })).toBe("Hoi groet");
		}
	});

	it("keeps a title whose first character is not a known state mark", () => {
		expect(getTerminalName({ runtimeTitle: "★ release" })).toBe("★ release");
		expect(getTerminalName({ runtimeTitle: "✳release" })).toBe("✳release");
	});

	it("falls back to the saved name when there is no live title", () => {
		expect(getTerminalName({ runtimeTitle: " ", customTitle: "Build" })).toBe(
			"Build",
		);
		expect(getTerminalName({ runtimeTitle: "✳ " })).toBeUndefined();
	});
});
