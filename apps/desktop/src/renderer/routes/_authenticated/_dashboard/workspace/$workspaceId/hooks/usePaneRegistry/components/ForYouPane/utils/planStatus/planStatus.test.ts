import { describe, expect, test } from "bun:test";
import type {
	SessionCheck,
	SessionRow,
} from "../../../SessionsPane/utils/deriveSessionRows";
import {
	type ActionInput,
	buildForYouModel,
	type PlanInput,
	type QuestionSetInput,
} from "../buildForYouModel";
import { planStatus, STUCK_AFTER_MS } from "./planStatus";

const NOW = Date.parse("2026-12-11T18:00:00Z");

function plan(statuses: string[], extra: Partial<PlanInput> = {}): PlanInput {
	return {
		key: "261211-plan",
		title: "Plan",
		description: null,
		status: "in-progress",
		created: "2026-12-11",
		updated: "2026-12-11T17:00:00Z",
		phases: statuses.map((status, index) => ({
			n: index + 1,
			title: `Phase ${index + 1}`,
			status,
		})),
		sessions: [{ workspaceId: "ws-1", name: "feature" }],
		...extra,
	};
}

function row(extra: Partial<SessionRow> = {}): SessionRow {
	return {
		workspaceId: "ws-1",
		name: "feature",
		branch: "feature",
		agentStatus: "idle",
		lastAgentEventAt: null,
		agentTerminalId: "t-1",
		waitingOn: { kind: "idle" },
		activity: null,
		checks: null,
		worktree: null,
		ports: [],
		...extra,
	};
}

function activity(
	extra: Partial<Extract<SessionRow["activity"], { unreadable: false }>>,
): SessionRow["activity"] {
	return {
		unreadable: false,
		plan: "Plan",
		phase: null,
		step: null,
		needs: null,
		isVoorman: false,
		updatedAt: "2026-12-11T17:30:00Z",
		staleForMs: null,
		...extra,
	};
}

function statusOf(
	input: PlanInput,
	rows: SessionRow[] = [],
	options: {
		actions?: ActionInput[];
		sets?: QuestionSetInput[];
		marked?: boolean;
		now?: number;
	} = {},
) {
	const model = buildForYouModel(
		[input],
		options.actions ?? [],
		options.sets ?? [],
	).plans[0];
	if (!model) throw new Error("no plan");
	return planStatus(model, rows, options.marked ?? false, options.now ?? NOW);
}

const queuedCheck: SessionCheck = {
	name: "e2e",
	state: "queued",
	position: 6,
	since: "2026-12-11T17:26:38Z",
	stale: false,
};

describe("planStatus", () => {
	test("an open question or a need of a session waits on the user", () => {
		const needs = statusOf(plan(["in-progress"]), [
			row({
				waitingOn: { kind: "you", needs: "Look at the table" },
				activity: activity({ needs: "Look at the table" }),
			}),
		]);
		expect(needs.kind).toBe("you");
		expect(needs.next).toEqual({ kind: "needs", text: "Look at the table" });

		const action = statusOf(plan(["in-progress"]), [], {
			actions: [
				{
					id: "a-1",
					title: "Add the key",
					plan: "261211-plan",
					status: "open",
					ready: true,
					createdAt: NOW,
					workspaceId: "ws-1",
				},
			],
		});
		expect(action.kind).toBe("you");
		expect(action.next).toEqual({ kind: "waiting", count: 1 });
	});

	test("a queued or running check of its session is shown with the check", () => {
		const status = statusOf(plan(["in-progress"]), [
			row({
				checks: [queuedCheck],
				waitingOn: { kind: "queued", check: queuedCheck },
			}),
		]);
		expect(status.kind).toBe("check");
		expect(status.next).toEqual({ kind: "check", check: queuedCheck });
	});

	test("a working session runs the plan, with its step", () => {
		const status = statusOf(plan(["completed", "in-progress"]), [
			row({
				agentStatus: "working",
				activity: activity({ step: "Write the tests" }),
			}),
		]);
		expect(status.kind).toBe("running");
		expect(status.next).toEqual({ kind: "step", text: "Write the tests" });
	});

	test("a started plan without word for two days is stuck", () => {
		const status = statusOf(
			plan(["completed", "in-progress"], {
				updated: "2026-12-01",
				sessions: [],
			}),
			[],
			{ now: Date.parse("2026-12-01") + STUCK_AFTER_MS + 1 },
		);
		expect(status.kind).toBe("stuck");
		expect(status.next?.kind).toBe("quiet");
	});

	test("a finished plan with a workspace left is done but not cleaned up", () => {
		const status = statusOf(
			plan(["completed", "completed"], {
				sessions: [],
				workspaces: [
					{ workspaceId: "ws-2", name: "branch-x", mergedIntoBase: true },
				],
			}),
		);
		expect(status.kind).toBe("done-open");
		expect(status.next).toEqual({
			kind: "clean-up",
			workspace: { workspaceId: "ws-2", name: "branch-x", mergedIntoBase: true },
		});
	});

	test("a finished plan without a workspace, or a marked one, is done", () => {
		expect(
			statusOf(plan(["completed"], { sessions: [], workspaces: [] })).kind,
		).toBe("done");
		const marked = statusOf(plan(["in-progress"]), [], { marked: true });
		expect(marked.kind).toBe("done");
		expect(marked.next).toBeNull();
	});

	test("a plan with no phase started has not begun", () => {
		expect(statusOf(plan(["pending", "pending"], { sessions: [] })).kind).toBe(
			"later",
		);
	});

	test("a session that names the plan by title belongs to it", () => {
		const status = statusOf(plan(["in-progress"], { sessions: [] }), [
			row({
				workspaceId: "ws-9",
				agentStatus: "working",
				activity: activity({ step: "Build" }),
			}),
		]);
		expect(status.rows.map((item) => item.workspaceId)).toEqual(["ws-9"]);
	});
});
