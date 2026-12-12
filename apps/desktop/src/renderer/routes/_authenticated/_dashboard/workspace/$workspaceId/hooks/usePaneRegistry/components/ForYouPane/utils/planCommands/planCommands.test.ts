import { describe, expect, test } from "bun:test";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import { buildForYouModel, type PlanInput } from "../buildForYouModel";
import type { PlanStatus } from "../planStatus";
import {
	availablePlanCommands,
	choosePlanRoute,
	type PlanCommandKind,
	planCommandMessage,
	workspaceNameFor,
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
	branch: "ascensie/rule-table",
	phases: [
		{ n: 1, title: "Model", status: "completed" },
		{ n: 2, title: "Editor", status: "pending" },
	],
	sessions: [],
	workspaces: [],
};

function modelOf(input: PlanInput) {
	const [model] = buildForYouModel([input], [], []).plans;
	if (!model) throw new Error("no plan");
	return model;
}

const quiet = (
	reason: "no-workspace" | "no-session" | "session-quiet",
): Pick<PlanStatus, "kind" | "next"> => ({
	kind: "stuck",
	next: { kind: "quiet", since: NOW, reason, step: null },
});

const noMarks = { marked: false, queued: false };

describe("availablePlanCommands", () => {
	test("each state shows the buttons that move it on", () => {
		expect(
			availablePlanCommands({ kind: "later", next: null }, noMarks),
		).toEqual({ primary: "queue", others: ["start"] });
		expect(
			availablePlanCommands({ kind: "queued", next: null }, noMarks),
		).toEqual({ primary: "start", others: ["unqueue"] });
		expect(availablePlanCommands(quiet("no-workspace"), noMarks)).toEqual({
			primary: "continue",
			others: ["queue", "mark"],
		});
		expect(availablePlanCommands(quiet("no-session"), noMarks)).toEqual({
			primary: "continue",
			others: ["look", "mark"],
		});
		expect(
			availablePlanCommands({ kind: "running", next: null }, noMarks),
		).toEqual({ primary: "look", others: ["mark"] });
		expect(availablePlanCommands({ kind: "you", next: null }, noMarks)).toEqual(
			{
				primary: null,
				others: ["look"],
			},
		);
		expect(
			availablePlanCommands({ kind: "done", next: null }, noMarks),
		).toEqual({ primary: null, others: [] });
		expect(
			availablePlanCommands(
				{ kind: "done", next: null },
				{ marked: true, queued: false },
			),
		).toEqual({ primary: "reopen", others: [] });
	});

	test("a plan that has not begun cannot be marked as done", () => {
		const { primary, others } = availablePlanCommands(
			{ kind: "later", next: null },
			noMarks,
		);
		expect([primary, ...others]).not.toContain("mark");
	});
});

describe("planCommandMessage", () => {
	test("every command names the plan's title and folder", () => {
		const model = modelOf(plan);
		for (const kind of [
			"look",
			"queue",
			"start",
			"continue",
			"clean-up",
			"files-done",
		] as PlanCommandKind[]) {
			const text = planCommandMessage(kind, model, "plan-table").message ?? "";
			expect(text).toContain("One rule table");
			expect(text).toContain("(261211-regeltabel)");
		}
	});

	test("a start names the first phase that is not done", () => {
		const text =
			planCommandMessage("continue", modelOf(plan), null).message ?? "";
		expect(text).toContain("from phase 2: Editor");
	});
});

describe("choosePlanRoute", () => {
	const status = (rows: SessionRow[] = []) => ({ rows, next: null });

	test("a living voorman gets what he decides; a start goes past him", () => {
		const model = modelOf(plan);
		expect(choosePlanRoute("look", model, status(), [row()], NOW)).toEqual({
			kind: "voorman",
			workspaceId: "ws-voorman",
			name: "Voorman",
			terminalId: "t-voorman",
		});
		expect(choosePlanRoute("start", model, status(), [row()], NOW)).toEqual({
			kind: "create",
			name: "rule-table",
			branch: "ascensie/rule-table",
		});
	});

	test("without a voorman the queue is a mark in the file", () => {
		expect(choosePlanRoute("queue", modelOf(plan), status(), [], NOW)).toEqual({
			kind: "queue-file",
		});
	});

	test("a start uses the plan's session, else its workspace, else a new one", () => {
		const withWorkspace = modelOf({
			...plan,
			workspaces: [
				{ workspaceId: "ws-old", name: "old", mergedIntoBase: true },
				{ workspaceId: "ws-plan", name: "plan-table", mergedIntoBase: false },
			],
		});
		expect(
			choosePlanRoute("continue", withWorkspace, status(), [], NOW),
		).toEqual({ kind: "run", workspaceId: "ws-plan", name: "plan-table" });

		const session = row({
			workspaceId: "ws-plan",
			name: "plan-table",
			agentTerminalId: "t-plan",
		});
		expect(
			choosePlanRoute("continue", withWorkspace, status([session]), [], NOW),
		).toEqual({
			kind: "session",
			workspaceId: "ws-plan",
			name: "plan-table",
			terminalId: "t-plan",
		});
	});
});

test("a new workspace is named after the plan's branch, else its folder", () => {
	expect(workspaceNameFor({ key: "261211-x", branch: "ascensie/plan-y" })).toBe(
		"plan-y",
	);
	expect(workspaceNameFor({ key: "261211-x", branch: null })).toBe("261211-x");
});
