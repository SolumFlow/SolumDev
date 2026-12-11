import type {
	SessionCheck,
	SessionRow,
} from "../../../SessionsPane/utils/deriveSessionRows";
import type {
	ActionInput,
	ModelPlan,
	PlanWorkspaceInput,
	QuestionSetInput,
} from "../buildForYouModel";

/** Two days without a word from the plan or its sessions. */
export const STUCK_AFTER_MS = 2 * 24 * 60 * 60_000;

export const PLAN_STATUS_ORDER = [
	"you",
	"check",
	"running",
	"stuck",
	"done-open",
	"later",
	"done",
] as const;

export type PlanStatusKind = (typeof PLAN_STATUS_ORDER)[number];

/** What the plan needs now; the pane turns it into words. */
export type PlanNextStep =
	| { kind: "needs"; text: string }
	| { kind: "waiting"; count: number }
	| { kind: "check"; check: SessionCheck }
	| { kind: "step"; text: string }
	| { kind: "quiet"; since: number }
	| {
			kind: "clean-up";
			workspace: PlanWorkspaceInput;
	  };

export interface PlanStatus {
	kind: PlanStatusKind;
	next: PlanNextStep | null;
	/** The plan's own session rows: by status file or by workspace. */
	rows: SessionRow[];
	/** The last word from the plan files or its sessions. */
	updatedAt: number | null;
}

const FINISHED = new Set(["completed", "cancelled", "done"]);

export function isModelPlanFinished(
	model: Pick<ModelPlan<ActionInput, QuestionSetInput>, "plan" | "phases">,
): boolean {
	return (
		FINISHED.has(model.plan.status) ||
		(model.phases.length > 0 &&
			model.phases.every((phase) => phase.state === "done"))
	);
}

/** The session rows that work on this plan. */
export function planRows(
	model: Pick<ModelPlan<ActionInput, QuestionSetInput>, "plan">,
	rows: SessionRow[],
): SessionRow[] {
	const ids = new Set([
		...model.plan.sessions.map((session) => session.workspaceId),
		...(model.plan.workspaces ?? []).map((workspace) => workspace.workspaceId),
	]);
	const title = model.plan.title.trim().toLowerCase();
	return rows.filter((row) => {
		if (ids.has(row.workspaceId)) return true;
		const plan =
			row.activity && !row.activity.unreadable ? row.activity.plan : null;
		const named = plan?.trim().toLowerCase();
		return named === title || named === model.plan.key.toLowerCase();
	});
}

function activityOf(row: SessionRow) {
	return row.activity && !row.activity.unreadable ? row.activity : null;
}

function lastWord(
	model: ModelPlan<ActionInput, QuestionSetInput>,
	rows: SessionRow[],
): number | null {
	const times = [
		model.plan.updated ?? model.plan.created,
		...rows.map((row) => activityOf(row)?.updatedAt ?? null),
	]
		.map((value) => (value ? Date.parse(value) : Number.NaN))
		.filter((time) => !Number.isNaN(time));
	const agent = rows
		.map((row) => row.lastAgentEventAt)
		.filter((time): time is number => time !== null);
	const all = [...times, ...agent];
	return all.length > 0 ? Math.max(...all) : null;
}

/** One status per plan and what it needs now, in the order of {@link PLAN_STATUS_ORDER}. */
export function planStatus(
	model: ModelPlan<ActionInput, QuestionSetInput>,
	allRows: SessionRow[],
	marked: boolean,
	now: number,
): PlanStatus {
	const rows = planRows(model, allRows);
	const updatedAt = lastWord(model, rows);
	return { ...decide(model, rows, marked, now, updatedAt), rows, updatedAt };
}

function decide(
	model: ModelPlan<ActionInput, QuestionSetInput>,
	rows: SessionRow[],
	marked: boolean,
	now: number,
	since: number | null,
): Pick<PlanStatus, "kind" | "next"> {
	if (marked) return { kind: "done", next: null };

	const needs = rows
		.map((row) => activityOf(row)?.needs)
		.find((text): text is string => Boolean(text));
	const asking = rows.some(
		(row) => row.waitingOn.kind === "questions" || row.waitingOn.kind === "you",
	);
	if (model.waitingCount > 0 || needs || asking) {
		return {
			kind: "you",
			next: needs
				? { kind: "needs", text: needs }
				: { kind: "waiting", count: Math.max(model.waitingCount, 1) },
		};
	}

	const checks = rows.flatMap((row) =>
		Array.isArray(row.checks) ? row.checks : [],
	);
	const activeCheck =
		checks.find((check) => check.state === "queued") ??
		checks.find((check) => check.state === "running" && !check.stale);
	if (activeCheck) {
		return { kind: "check", next: { kind: "check", check: activeCheck } };
	}

	const working = rows.find((row) => row.agentStatus === "working");
	if (working) {
		const step = activityOf(working)?.step;
		return {
			kind: "running",
			next: step ? { kind: "step", text: step } : null,
		};
	}

	if (isModelPlanFinished(model)) {
		const workspaces = model.plan.workspaces ?? [];
		const left =
			workspaces.find((workspace) => workspace.mergedIntoBase !== true) ??
			workspaces[0];
		return left
			? {
					kind: "done-open",
					next: { kind: "clean-up", workspace: left },
				}
			: { kind: "done", next: null };
	}

	if (model.phases.every((phase) => phase.state === "later")) {
		return { kind: "later", next: null };
	}

	if (since !== null && now - since > STUCK_AFTER_MS) {
		return { kind: "stuck", next: { kind: "quiet", since } };
	}
	const step = rows.map((row) => activityOf(row)?.step).find(Boolean);
	return {
		kind: "running",
		next: step ? { kind: "step", text: step } : null,
	};
}
