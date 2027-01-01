export type MockUpState =
	/** The session ended; nobody can take an answer. */
	| "stopped"
	/** The window is open, but the app cannot answer it. */
	| "session-only"
	/** An answer was sent and did not arrive. */
	| "not-arrived"
	/** The session gave no address to look at. */
	| "no-link"
	/** The user closed the window; an answer goes as a message. */
	| "window-closed"
	| "open";

/** What the user can do with a mock-up question now. */
export function mockUpState(
	set: {
		sessionActive: boolean;
		dialog?: "waiting" | "dismissed" | "session-only";
	},
	{ hasLink, sendFailed }: { hasLink: boolean; sendFailed: boolean },
): MockUpState {
	if (!set.sessionActive) return "stopped";
	if (set.dialog === "session-only") return "session-only";
	if (sendFailed) return "not-arrived";
	if (!hasLink) return "no-link";
	return set.dialog === "dismissed" ? "window-closed" : "open";
}

export function canAnswerHere(state: MockUpState): boolean {
	return state === "open" || state === "window-closed";
}
