import { describe, expect, test } from "bun:test";
import { canAnswerHere, mockUpState } from "./mockUpState";

const FINE = { hasLink: true, sendFailed: false };

describe("mockUpState", () => {
	test("an open or a closed window can be answered here", () => {
		const open = mockUpState({ sessionActive: true, dialog: "waiting" }, FINE);
		const closed = mockUpState(
			{ sessionActive: true, dialog: "dismissed" },
			FINE,
		);
		expect([open, closed]).toEqual(["open", "window-closed"]);
		expect([open, closed].every(canAnswerHere)).toBe(true);
	});

	test("what blocks the answer most comes first", () => {
		const failed = { hasLink: false, sendFailed: true };
		expect(
			mockUpState({ sessionActive: false, dialog: "session-only" }, failed),
		).toBe("stopped");
		expect(
			mockUpState({ sessionActive: true, dialog: "session-only" }, failed),
		).toBe("session-only");
		expect(
			mockUpState({ sessionActive: true, dialog: "waiting" }, failed),
		).toBe("not-arrived");
		expect(
			mockUpState(
				{ sessionActive: true, dialog: "waiting" },
				{ ...FINE, hasLink: false },
			),
		).toBe("no-link");
	});
});
