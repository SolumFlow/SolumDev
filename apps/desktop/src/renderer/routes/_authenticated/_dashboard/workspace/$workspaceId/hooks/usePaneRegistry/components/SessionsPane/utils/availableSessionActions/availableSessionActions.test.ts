import { describe, expect, test } from "bun:test";
import type { SessionRow } from "../deriveSessionRows";
import { availableSessionActions } from "./availableSessionActions";

const STARTED = Date.parse("2026-12-10T20:00:00Z");

function agentSession(terminalId: string) {
	return {
		terminalId,
		agent: { agentId: "claude", startedAt: STARTED },
		number: null,
		report: null,
		activity: null,
	};
}

function row(overrides: Partial<SessionRow> = {}): SessionRow {
	return {
		workspaceId: "ws",
		name: "ws",
		branch: "ws",
		agentStatus: "review",
		lastAgentEventAt: null,
		agentTerminalId: "term",
		terminals: [],
		agentSessions: [agentSession("term")],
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

const NOW = Date.parse("2026-12-10T21:10:00Z");

const voorman = row({
	workspaceId: "dev",
	agentStatus: "idle",
	agentTerminalId: "voorman-term",
	terminals: [],
	agentSessions: [agentSession("voorman-term")],
	worktree: { uncommitted: 0, unpushed: 0, hasUpstream: true, files: [] },
	activity: {
		unreadable: false,
		plan: "Voorman",
		phase: null,
		step: "Wacht op werk",
		needs: null,
		isVoorman: true,
		updatedAt: "2026-12-10T21:00:00Z",
		staleForMs: null,
	},
});

describe("availableSessionActions", () => {
	test("a workspace where no agent runs gets no button that types into it", () => {
		const actions = availableSessionActions(
			row({ agentSessions: [] }),
			null,
			NOW,
		);
		expect(actions.continue).toBe(false);
		expect(actions.message).toBe(false);
	});

	test("a finished session with a plan can go on or get a message", () => {
		const actions = availableSessionActions(row(), null, NOW);
		expect(actions.continue).toBe(true);
		expect(actions.message).toBe(true);
		expect(actions.askVoorman).toBe(false);
	});

	test("a working agent gets no button that types into it", () => {
		const actions = availableSessionActions(
			row({ agentStatus: "working", waitingOn: { kind: "working" } }),
			voorman,
			NOW,
		);
		expect(actions.continue).toBe(false);
		expect(actions.message).toBe(false);
		expect(actions.askVoorman).toBe(true);
	});

	test("a session with open questions is answered on its card, not here", () => {
		const actions = availableSessionActions(
			row({ waitingOn: { kind: "questions", count: 1, failed: false } }),
			null,
			NOW,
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
			availableSessionActions(row({ checks: [stale] }), null, NOW).fetchResult,
		).toEqual({ check: stale, quietSince: Date.parse(stale.since) });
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
				NOW,
			).cleanUp,
		).toBe(true);
		expect(
			availableSessionActions(row({ agentStatus: "idle" }), null, NOW).cleanUp,
		).toBe(false);
		expect(
			availableSessionActions(
				row({
					agentStatus: "idle",
					worktree: { ...clean, hasUpstream: false },
				}),
				null,
				NOW,
			).cleanUp,
		).toBe(false);
	});

	test("an uncounted push state is not safe to clean up", () => {
		expect(
			availableSessionActions(
				row({
					agentStatus: "idle",
					worktree: {
						uncommitted: 0,
						unpushed: null,
						hasUpstream: true,
						files: [],
					},
				}),
				null,
				NOW,
			).cleanUp,
		).toBe(false);
	});

	test("the voorman is never offered for clean-up or asked about himself", () => {
		const actions = availableSessionActions(voorman, voorman, NOW);
		expect(actions.askVoorman).toBe(false);
		expect(actions.cleanUp).toBe(false);
	});

	test("a voorman without word for an hour is not asked", () => {
		const later = NOW + 2 * 60 * 60_000;
		expect(availableSessionActions(row(), voorman, later).askVoorman).toBe(
			false,
		);
	});
});
