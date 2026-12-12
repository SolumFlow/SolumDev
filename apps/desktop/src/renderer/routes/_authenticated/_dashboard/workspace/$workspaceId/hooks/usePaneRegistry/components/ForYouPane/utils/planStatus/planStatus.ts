import type {
	SessionCheck,
	SessionRow,
} from "../../../SessionsPane/utils/deriveSessionRows";
import {
	type ActionInput,
	FINISHED_STATUSES,
	type ModelPlan,
	normalizePlanStatus,
	type PlanWorkspaceInput,
	type QuestionSetInput,
} from "../buildForYouModel";

/** Two days without a word from the plan or its sessions. */
export const STUCK_AFTER_MS = 2 * 24 * 60 * 60_000;

export const PLAN_STATUS_ORDER = [
	"you",
	"check",
	"running",
	"paused",
	"queued",
	"stuck",
	"done-open",
	"later",
	"done",
] as const;

export type PlanStatusKind = (typeof PLAN_STATUS_ORDER)[number];

/** Why nobody moves a paused or stalled plan: there is no workspace, no session in it, or the session went quiet. */
export type StalledReason = "no-workspace" | "no-session" | "session-quiet";

/** What the plan needs now; the pane turns it into words. */
export type PlanNextStep =
	| { kind: "needs"; text: string }
	| { kind: "waiting"; count: number }
	| { kind: "check"; check: SessionCheck }
	| { kind: "step"; text: string }
	| {
			kind: "quiet";
			/** Null when neither the plan files nor a session ever gave a time. */
			since: number | null;
			reason: StalledReason;
			/** The last step its session wrote, if any. */
			step: string | null;
	  }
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

/** Done: plan.md says completed, done or cancelled, or every phase is done. A mark of the user counts apart. */
export function isModelPlanFinished(
	model: Pick<ModelPlan<ActionInput, QuestionSetInput>, "plan" | "phases">,
): boolean {
	return (
		FINISHED_STATUSES.has(normalizePlanStatus(model.plan.status)) ||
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
	return rows.filter(
		(row) => ids.has(row.workspaceId) || namesPlan(model, row),
	);
}

function activityOf(row: SessionRow) {
	return row.activity && !row.activity.unreadable ? row.activity : null;
}

function namesPlan(
	model: Pick<ModelPlan<ActionInput, QuestionSetInput>, "plan">,
	row: SessionRow,
): boolean {
	const named = activityOf(row)?.plan?.trim().toLowerCase();
	return (
		named === model.plan.title.trim().toLowerCase() ||
		named === model.plan.key.toLowerCase()
	);
}

/**
 * A finished plan only comes back to life by a session that still works on it:
 * its status file names this plan and is newer than the plan files, and its
 * workspace is not in dev yet.
 */
function reopensFinishedPlan(
	model: ModelPlan<ActionInput, QuestionSetInput>,
	row: SessionRow,
): boolean {
	if (!namesPlan(model, row)) return false;
	const merged = (model.plan.workspaces ?? []).some(
		(workspace) =>
			workspace.workspaceId === row.workspaceId &&
			workspace.mergedIntoBase === true,
	);
	if (merged) return false;
	const filesAt = Date.parse(model.plan.updated ?? model.plan.created ?? "");
	const statusAt = Date.parse(activityOf(row)?.updatedAt ?? "");
	return (
		Number.isNaN(filesAt) || (!Number.isNaN(statusAt) && statusAt > filesAt)
	);
}

function stalledReason(
	model: ModelPlan<ActionInput, QuestionSetInput>,
	rows: SessionRow[],
): StalledReason {
	if (rows.some((row) => row.agentTerminalId !== null)) return "session-quiet";
	if (rows.length > 0 || (model.plan.workspaces ?? []).length > 0)
		return "no-session";
	return "no-workspace";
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
	queued = false,
): PlanStatus {
	const rows = planRows(model, allRows);
	const updatedAt = lastWord(model, rows);
	return {
		...decide(model, rows, { marked, queued }, now, updatedAt),
		rows,
		updatedAt,
	};
}

function decide(
	model: ModelPlan<ActionInput, QuestionSetInput>,
	ownRows: SessionRow[],
	{ marked, queued }: { marked: boolean; queued: boolean },
	now: number,
	since: number | null,
): Pick<PlanStatus, "kind" | "next"> {
	if (marked) return { kind: "done", next: null };
	const finished = isModelPlanFinished(model);
	const rows = finished
		? ownRows.filter((row) => reopensFinishedPlan(model, row))
		: ownRows;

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

	if (finished) {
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

	if (queued) return { kind: "queued", next: null };

	if (model.phases.every((phase) => phase.state === "later")) {
		return { kind: "later", next: null };
	}

	const step = rows.map((row) => activityOf(row)?.step).find(Boolean) ?? null;
	const recent = since !== null && now - since <= STUCK_AFTER_MS;
	return {
		kind: recent ? "paused" : "stuck",
		next: {
			kind: "quiet",
			since,
			reason: stalledReason(model, rows),
			step,
		},
	};
}
