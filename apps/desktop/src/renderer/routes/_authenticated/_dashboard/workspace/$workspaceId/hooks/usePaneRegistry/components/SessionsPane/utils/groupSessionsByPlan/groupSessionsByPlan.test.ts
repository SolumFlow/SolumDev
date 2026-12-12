import { describe, expect, test } from "bun:test";
import type { SessionRow } from "../deriveSessionRows";
import { groupSessionsByPlan } from "./groupSessionsByPlan";

function row(
	workspaceId: string,
	report: { plan?: string; phase?: number; voorman?: boolean } | null,
): SessionRow {
	return {
		workspaceId,
		name: workspaceId,
		branch: workspaceId,
		agentStatus: "idle",
		lastAgentEventAt: null,
		agentTerminalId: null,
		terminals: [],
		agentSessions: [],
		waitingOn: { kind: "idle" },
		activity: report && {
			unreadable: false,
			plan: report.plan ?? null,
			phase:
				report.phase === undefined
					? null
					: { current: report.phase, total: 4, name: null },
			step: null,
			needs: null,
			isVoorman: report.voorman ?? false,
			updatedAt: "2026-12-10T21:00:00Z",
			staleForMs: null,
		},
		checks: null,
		worktree: null,
		ports: [],
	};
}

const ids = (rows: SessionRow[]) => rows.map((r) => r.workspaceId);

describe("groupSessionsByPlan", () => {
	test("puts sessions of one plan together in phase order", () => {
		const { groups } = groupSessionsByPlan([
			row("p3", { plan: "Presets", phase: 3 }),
			row("other", { plan: "WhatsApp", phase: 1 }),
			row("p1", { plan: "presets ", phase: 1 }),
			row("p2", { plan: "Presets", phase: 2 }),
		]);
		expect(groups.map((group) => group.plan)).toEqual(["Presets", "WhatsApp"]);
		expect(ids(groups[0]?.rows ?? [])).toEqual(["p1", "p2", "p3"]);
	});

	test("orders groups by their most urgent session and keeps sessions without a plan last", () => {
		const { groups } = groupSessionsByPlan([
			row("loose", null),
			row("b", { plan: "B" }),
			row("a", { plan: "A" }),
		]);
		expect(groups.map((group) => group.plan)).toEqual(["B", "A", null]);
	});

	test("takes the voorman out of the groups", () => {
		const { voorman, groups } = groupSessionsByPlan([
			row("v", { plan: "Voorman", voorman: true }),
			row("a", { plan: "A" }),
		]);
		expect(voorman?.workspaceId).toBe("v");
		expect(groups.map((group) => group.plan)).toEqual(["A"]);
	});
});
