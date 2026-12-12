import { expect, test } from "bun:test";
import type { AgentSession, SessionRow } from "../deriveSessionRows";
import { sessionViewKey, splitSessionsByAgent } from "./splitSessionsByAgent";

function session(terminalId: string, number: number | null, plan: string) {
	return {
		terminalId,
		agent: { agentId: "claude", startedAt: number ?? 1 },
		number,
		report: null,
		activity: {
			unreadable: false,
			plan,
			phase: null,
			step: null,
			needs: null,
			isVoorman: false,
			updatedAt: "2026-12-12T10:00:00Z",
			staleForMs: null,
		},
	} satisfies AgentSession;
}

function row(agentSessions: AgentSession[]): SessionRow {
	return {
		workspaceId: "ws",
		name: "Both",
		branch: "both",
		agentStatus: "idle",
		lastAgentEventAt: null,
		agentTerminalId: "t-2",
		terminals: [],
		agentSessions,
		waitingOn: { kind: "idle" },
		activity: null,
		checks: null,
		worktree: null,
		ports: [],
	};
}

test("a workspace with two agents gives two rows, each with its own plan and terminal", () => {
	const views = splitSessionsByAgent([
		row([session("t-1", 1, "Plate"), session("t-2", 2, "AI")]),
	]);
	expect(
		views.map((view) => [
			sessionViewKey(view),
			view.agentTerminalId,
			view.activity?.unreadable === false ? view.activity.plan : null,
		]),
	).toEqual([
		["ws:t-1", "t-1", "Plate"],
		["ws:t-2", "t-2", "AI"],
	]);
});

test("a workspace with one agent or none stays one row", () => {
	expect(
		splitSessionsByAgent([row([session("t-1", null, "Plate")])]).map(
			sessionViewKey,
		),
	).toEqual(["ws"]);
	expect(splitSessionsByAgent([row([])]).map(sessionViewKey)).toEqual(["ws"]);
});
