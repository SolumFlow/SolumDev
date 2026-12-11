import { describe, expect, test } from "bun:test";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import type { PlanInput } from "../buildForYouModel";
import {
	availablePlanCommands,
	choosePlanCommandTarget,
	type PlanCommandKind,
	planCommandMessage,
} from "./planCommands";

const NOW = Date.parse("2026-12-11T18:00:00Z");

function row(extra: Partial<SessionRow> = {}): SessionRow {
	return {
		workspaceId: "ws-voorman",
		name: "Voorman",
		branch: "dev",
		agentStatus: "idle",
		lastAgentEventAt: null,
		agentTerminalId: "t-voorman",
		waitingOn: { kind: "idle" },
		activity: {
			unreadable: false,
			plan: null,
			phase: null,
			step: null,
			needs: null,
			isVoorman: true,
			updatedAt: "2026-12-11T17:50:00Z",
			staleForMs: null,
		},
		checks: null,
		worktree: null,
		ports: [],
		...extra,
	};
}

const plan: PlanInput = {
	key: "261211-regeltabel",
	title: "One rule table",
	description: null,
	status: "in-progress",
	created: null,
	updated: null,
	phases: [],
	sessions: [],
	workspaces: [
		{ workspaceId: "ws-old", name: "old", mergedIntoBase: true },
		{ workspaceId: "ws-plan", name: "plan-table", mergedIntoBase: false },
	],
};

describe("availablePlanCommands", () => {
	test("each status shows its buttons", () => {
		expect(availablePlanCommands("you")).toEqual(["look", "finish"]);
		expect(availablePlanCommands("stuck")).toEqual(["look", "finish"]);
		expect(availablePlanCommands("done-open")).toEqual([
			"look",
			"finish",
			"clean-up",
		]);
		expect(availablePlanCommands("done")).toEqual([]);
	});
});

describe("planCommandMessage", () => {
	test("every command names the plan's title and folder", () => {
		for (const kind of [
			"look",
			"finish",
			"clean-up",
			"files-done",
		] as PlanCommandKind[]) {
			const text = planCommandMessage(kind, plan, "plan-table").message ?? "";
			expect(text).toContain("One rule table");
			expect(text).toContain("(261211-regeltabel)");
		}
		expect(
			planCommandMessage("clean-up", plan, "plan-table").message,
		).toContain("workspace plan-table");
	});
});

describe("choosePlanCommandTarget", () => {
	test("a living voorman gets the command", () => {
		expect(
			choosePlanCommandTarget({ plan, workspaceId: null }, [row()], NOW),
		).toEqual({
			kind: "voorman",
			workspaceId: "ws-voorman",
			name: "Voorman",
			terminalId: "t-voorman",
		});
	});

	test("without a voorman a new session starts in the plan's open workspace", () => {
		const quiet = row({
			activity: {
				unreadable: false,
				plan: null,
				phase: null,
				step: null,
				needs: null,
				isVoorman: true,
				updatedAt: "2026-12-10T10:00:00Z",
				staleForMs: null,
			},
		});
		expect(
			choosePlanCommandTarget({ plan, workspaceId: null }, [quiet], NOW),
		).toEqual({
			kind: "new-session",
			workspaceId: "ws-plan",
			name: "plan-table",
		});
	});

	test("a plan without a workspace and without a voorman has no target", () => {
		expect(
			choosePlanCommandTarget(
				{ plan: { ...plan, workspaces: [] }, workspaceId: null },
				[],
				NOW,
			),
		).toEqual({ kind: "none" });
	});
});
