import { describe, expect, test } from "bun:test";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import type { ModelPhase } from "../buildForYouModel";
import { quietPhaseStatus } from "../phaseStatus";
import { planMessageFromTim, planMessageSuggestions } from "./planMessage";

function phases(states: ModelPhase["state"][]): ModelPhase[] {
	return states.map((state, index) => ({
		n: index + 1,
		title: `Phase ${index + 1}`,
		state,
		sessionName: null,
		sessionWorking: false,
		status: quietPhaseStatus(state === "done" ? "done" : "todo"),
	}));
}

const withQueuedCheck = {
	checks: [
		{
			name: "e2e",
			state: "queued",
			position: 3,
			since: "2026-12-11T17:00:00Z",
			stale: false,
		},
	],
} as unknown as SessionRow;

const ids = (list: ReturnType<typeof planMessageSuggestions>) =>
	list.map((item) => item.message);

describe("planMessageSuggestions", () => {
	test("a check in the queue offers to work on other phases in parallel", () => {
		expect(
			ids(
				planMessageSuggestions(
					{ phases: phases(["done", "running", "later"]) },
					{ kind: "check", rows: [withQueuedCheck] },
				),
			),
		).toEqual([
			"Continue with phase 2",
			"Put the phases that do not wait on the check to work in parallel now",
			"What holds this plan back?",
		]);
	});

	test("only the last phase open offers to finish the wrap-up", () => {
		expect(
			ids(
				planMessageSuggestions(
					{ phases: phases(["done", "done", "later"]) },
					{ kind: "stuck", rows: [] },
				),
			),
		).toEqual([
			"Continue with phase 3",
			"Finish the wrap-up",
			"What holds this plan back?",
		]);
	});
});

test("a message of the user names the plan in front", () => {
	expect(
		planMessageFromTim(
			{ title: "Plate as editor", key: "261201-plate" },
			"  continue with phase 6 ",
		).message,
	).toBe(
		"From Tim, about plan Plate as editor (261201-plate): continue with phase 6",
	);
});
