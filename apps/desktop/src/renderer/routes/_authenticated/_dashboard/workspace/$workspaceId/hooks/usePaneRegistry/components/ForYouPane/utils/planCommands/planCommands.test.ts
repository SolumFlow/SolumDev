import { describe, expect, test } from "bun:test";
import { buildForYouModel, type PlanInput } from "../buildForYouModel";
import type { PlanRecipient } from "../planRecipients";
import type { PlanStatus } from "../planStatus";
import {
	availablePlanCommands,
	choosePlanRoute,
	type PlanCommandKind,
	type PlanTargets,
	planCommandMessage,
	workspaceNameFor,
} from "./planCommands";

const NOW = Date.parse("2026-12-11T18:00:00Z");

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

test("a stalled plan asks the voorman to check for a running session first", () => {
	const text =
		planCommandMessage("continue", modelOf(plan), null, { toVoorman: true })
			.message ?? "";
	expect(text).toContain("phase 2: Editor");
	expect(text).toContain("already works on it");
});

describe("choosePlanRoute", () => {
	const status = { next: null };
	const agent = { agentId: "claude", startedAt: 1 };
	const recipient = (
		workspaceId: string,
		extra: Partial<PlanRecipient> = {},
	): PlanRecipient => ({
		workspaceId,
		workspaceName: workspaceId,
		terminalId: `t-${workspaceId}`,
		agent,
		confirmed: true,
		phase: null,
		terminalNumber: null,
		...extra,
	});
	const targets = (
		sessions: PlanRecipient[] = [],
		voorman: PlanRecipient | null = null,
		busy: string[] = [],
	): PlanTargets => ({
		voorman,
		recipients: { sessions, defaultTerminalId: null },
		busyWorkspaceIds: new Set(busy),
	});

	test("a living voorman gets what he decides; a start goes past him", () => {
		const model = modelOf(plan);
		const voorman = recipient("ws-voorman", { workspaceName: "Voorman" });
		const toVoorman = {
			kind: "voorman" as const,
			workspaceId: "ws-voorman",
			name: "Voorman",
			terminalId: "t-ws-voorman",
			agent,
		};
		expect(
			choosePlanRoute("look", model, status, targets([], voorman)),
		).toEqual(toVoorman);
		expect(
			choosePlanRoute("continue", model, status, targets([], voorman)),
		).toEqual(toVoorman);
		expect(
			choosePlanRoute("start", model, status, targets([], voorman)),
		).toEqual({
			kind: "create",
			name: "rule-table",
			branch: "ascensie/rule-table",
		});
	});

	test("without a voorman the queue is a mark in the file", () => {
		expect(choosePlanRoute("queue", modelOf(plan), status, targets())).toEqual({
			kind: "queue-file",
		});
	});

	test("without a voorman, look goes to the one confirmed session or nowhere", () => {
		const model = modelOf(plan);
		expect(choosePlanRoute("look", model, status, targets())).toEqual({
			kind: "none",
			reason: "no-session",
		});
		expect(
			choosePlanRoute(
				"look",
				model,
				status,
				targets([recipient("ws-a", { confirmed: false })]),
			),
		).toEqual({ kind: "none", reason: "no-session" });
		expect(
			choosePlanRoute(
				"look",
				model,
				status,
				targets([recipient("ws-a"), recipient("ws-b")]),
			),
		).toEqual({ kind: "none", reason: "several-sessions" });
		expect(
			choosePlanRoute("look", model, status, targets([recipient("ws-a")])),
		).toMatchObject({ kind: "session", terminalId: "t-ws-a", agent });
	});

	test("a start uses the confirmed session, else its own workspace, else a new one", () => {
		const withWorkspace = modelOf({
			...plan,
			workspaces: [
				{
					workspaceId: "ws-files",
					name: "other",
					mergedIntoBase: false,
					link: "files",
				},
				{
					workspaceId: "ws-old",
					name: "old",
					mergedIntoBase: true,
					link: "branch",
				},
				{
					workspaceId: "ws-plan",
					name: "plan-table",
					mergedIntoBase: false,
					link: "branch",
				},
			],
		});
		expect(
			choosePlanRoute("continue", withWorkspace, status, targets()),
		).toEqual({ kind: "run", workspaceId: "ws-plan", name: "plan-table" });
		expect(
			choosePlanRoute(
				"continue",
				withWorkspace,
				status,
				targets([recipient("ws-plan", { workspaceName: "plan-table" })]),
			),
		).toEqual({
			kind: "session",
			workspaceId: "ws-plan",
			name: "plan-table",
			terminalId: "t-ws-plan",
			agent,
		});
	});

	test("no second session starts while an agent runs in a workspace of the plan", () => {
		const model = modelOf({
			...plan,
			workspaces: [
				{
					workspaceId: "ws-plan",
					name: "plan-table",
					mergedIntoBase: false,
					link: "branch",
				},
				{
					workspaceId: "ws-files",
					name: "plan-files",
					mergedIntoBase: false,
					link: "files",
				},
			],
		});
		for (const busy of ["ws-plan", "ws-files"]) {
			for (const kind of ["start", "continue"] as const) {
				expect(
					choosePlanRoute(kind, model, status, targets([], null, [busy])),
				).toEqual({
					kind: "none",
					reason: "session-runs",
					workspaceName: busy === "ws-plan" ? "plan-table" : "plan-files",
				});
			}
		}
		expect(
			choosePlanRoute("continue", model, status, targets([], null, ["ws-x"])),
		).toEqual({ kind: "run", workspaceId: "ws-plan", name: "plan-table" });
	});

	test("a workspace that only holds the plan's files never runs its work", () => {
		const model = modelOf({
			...plan,
			branch: null,
			workspaces: [
				{
					workspaceId: "ws-ai",
					name: "AI",
					mergedIntoBase: false,
					link: "files",
				},
			],
		});
		expect(choosePlanRoute("continue", model, status, targets())).toEqual({
			kind: "create",
			name: "261211-regeltabel",
			branch: null,
		});
		expect(choosePlanRoute("clean-up", model, status, targets())).toEqual({
			kind: "none",
			reason: "no-workspace",
		});
	});
});

test("a new workspace is named after the plan's branch, else its folder", () => {
	expect(workspaceNameFor({ key: "261211-x", branch: "ascensie/plan-y" })).toBe(
		"plan-y",
	);
	expect(workspaceNameFor({ key: "261211-x", branch: null })).toBe("261211-x");
});
