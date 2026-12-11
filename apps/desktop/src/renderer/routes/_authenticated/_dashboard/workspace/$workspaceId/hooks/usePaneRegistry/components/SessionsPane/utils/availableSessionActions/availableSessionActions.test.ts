import { describe, expect, test } from "bun:test";
import type { SessionRow } from "../deriveSessionRows";
import { availableSessionActions } from "./availableSessionActions";

function row(overrides: Partial<SessionRow> = {}): SessionRow {
	return {
		workspaceId: "ws",
		name: "ws",
		branch: "ws",
		agentStatus: "review",
		lastAgentEventAt: null,
		agentTerminalId: "term",
		waitingOn: { kind: "review" },
		activity: {
			unreadable: false,
			plan: "Presets",
			phase: null,
			step: null,
			needs: null,
			isVoorman: false,
			updatedAt: "2026-12-10T21:00:00Z",
			staleForMs: null,
		},
		checks: null,
		worktree: { uncommitted: 3, unpushed: 0, hasUpstream: true, files: [] },
		ports: [],
		...overrides,
	};
}

const voorman = row({ workspaceId: "dev", agentTerminalId: "voorman-term" });

describe("availableSessionActions", () => {
	test("a finished session with a plan can go on or get a message", () => {
		const actions = availableSessionActions(row(), null);
		expect(actions.continue).toBe(true);
		expect(actions.message).toBe(true);
		expect(actions.askVoorman).toBe(false);
	});

	test("a working agent gets no button that types into it", () => {
		const actions = availableSessionActions(
			row({ agentStatus: "working", waitingOn: { kind: "working" } }),
			voorman,
		);
		expect(actions.continue).toBe(false);
		expect(actions.message).toBe(false);
		expect(actions.askVoorman).toBe(true);
	});

	test("a session with open questions is answered on its card, not here", () => {
		const actions = availableSessionActions(
			row({ waitingOn: { kind: "questions", count: 1, failed: false } }),
			null,
		);
		expect(actions.continue).toBe(false);
		expect(actions.message).toBe(false);
	});

	test("offers to fetch the result of a quiet running check", () => {
		const stale = {
			name: "e2e",
			state: "running" as const,
			position: undefined,
			since: "2026-12-10T18:33:54Z",
			stale: true,
		};
		expect(
			availableSessionActions(row({ checks: [stale] }), null).fetchResult,
		).toEqual(stale);
	});

	test("cleaning up needs a clean, pushed, idle worktree without a server", () => {
		const clean = {
			uncommitted: 0,
			unpushed: 0,
			hasUpstream: true,
			files: [],
		};
		expect(
			availableSessionActions(
				row({ agentStatus: "idle", worktree: clean }),
				null,
			).cleanUp,
		).toBe(true);
		expect(
			availableSessionActions(row({ agentStatus: "idle" }), null).cleanUp,
		).toBe(false);
		expect(
			availableSessionActions(
				row({
					agentStatus: "idle",
					worktree: { ...clean, hasUpstream: false },
				}),
				null,
			).cleanUp,
		).toBe(false);
	});

	test("the voorman is never offered for clean-up or asked about himself", () => {
		const actions = availableSessionActions(voorman, voorman);
		expect(actions.askVoorman).toBe(false);
	});
});
