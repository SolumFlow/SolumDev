import { expect, test } from "bun:test";
import { availablePlanCommands } from "../../../../utils/planCommands";
import type { PlanStatusKind } from "../../../../utils/planStatus";
import { rowCommand } from "./rowCommand";

const of = (kind: PlanStatusKind) =>
	rowCommand(
		availablePlanCommands(
			{ kind, next: null },
			{ marked: false, queued: false },
		),
	);

test("a plan that stands still gets the command that moves it on", () => {
	expect(of("paused")).toBe("continue");
	expect(of("stuck")).toBe("continue");
	expect(of("later")).toBe("queue");
	expect(of("queued")).toBe("start");
	expect(of("done-open")).toBe("clean-up");
});

test("a plan that moves, waits on the user or is done gets no button on its row", () => {
	expect(of("running")).toBeNull();
	expect(of("check")).toBeNull();
	expect(of("you")).toBeNull();
	expect(of("done")).toBeNull();
});
