import type { DashboardSidebarPort } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useDashboardSidebarPortsData";
import type { PaneStatus } from "shared/tabs-types";
import type { WorkspaceSessionStatus } from "../../hooks/useSessionStatus";

type ReadStatus<T> =
	Extract<NonNullable<T>, { unreadable: false }> extends {
		value: infer V;
	}
		? V
		: never;
type SessionStatus = ReadStatus<WorkspaceSessionStatus["session"]>;
type ChecksStatus = ReadStatus<WorkspaceSessionStatus["checks"]>;
type WorktreeSummary = NonNullable<WorkspaceSessionStatus["worktree"]>;

export const NO_STEP_AFTER_MS = 15 * 60_000;
export const STALE_ACTIVITY_AFTER_MS = 2 * 60 * 60_000;
/** A running check that has not reported for this long is probably gone. */
export const STALE_CHECK_AFTER_MS = 2 * 60 * 60_000;
export const VOORMAN_ROLE = "voorman";

export interface SessionSourceWorkspace {
	id: string;
	name: string;
	branch: string;
	projectId: string | null;
	hostType: string;
	agentStatus: PaneStatus;
	lastAgentEventAt: number | null;
	seenMarks: {
		terminals: ReadonlyArray<{ terminalId: string; lastEventAt: number }>;
	};
}

export type SessionCheck = ChecksStatus["checks"][number] & {
	/** Running, but silent for longer than {@link STALE_CHECK_AFTER_MS}. */
	stale: boolean;
};

export type WaitingOn =
	| { kind: "questions"; count: number; failed: boolean }
	| { kind: "continuing" }
	| { kind: "you"; needs: string | null }
	| { kind: "failed" }
	| { kind: "no-step"; sinceMs: number }
	| { kind: "queued"; check: SessionCheck }
	| { kind: "check-running"; check: SessionCheck }
	| { kind: "stale-check"; check: SessionCheck }
	| { kind: "review" }
	| { kind: "working" }
	| { kind: "idle" };

export type SessionActivity =
	| { unreadable: true }
	| {
			unreadable: false;
			plan: string | null;
			phase: SessionStatus["phase"] | null;
			step: string | null;
			needs: string | null;
			isVoorman: boolean;
			updatedAt: string;
			/** Set when the agent last reported more than two hours ago. */
			staleForMs: number | null;
	  };

export interface SessionRow {
	workspaceId: string;
	name: string;
	branch: string;
	agentStatus: PaneStatus;
	lastAgentEventAt: number | null;
	/** The terminal whose agent reported last. */
	agentTerminalId: string | null;
	waitingOn: WaitingOn;
	activity: SessionActivity | null;
	checks: SessionCheck[] | "unreadable" | null;
	worktree: WorktreeSummary | null;
	ports: DashboardSidebarPort[];
}

const WAITING_ORDER: Record<WaitingOn["kind"], number> = {
	questions: 0,
	you: 0,
	failed: 1,
	"no-step": 2,
	"stale-check": 2,
	queued: 3,
	"check-running": 3,
	review: 4,
	working: 5,
	continuing: 5,
	idle: 6,
};

function deriveWaitingOn(
	workspace: SessionSourceWorkspace,
	checks: SessionCheck[],
	questions: { open: number; continuing: boolean },
	needs: string | null,
	now: number,
): WaitingOn {
	if (questions.open > 0) {
		return {
			kind: "questions",
			count: questions.open,
			failed: workspace.agentStatus === "failed",
		};
	}
	if (workspace.agentStatus === "failed") return { kind: "failed" };
	if (questions.continuing) return { kind: "continuing" };
	if (
		workspace.agentStatus === "permission" ||
		(needs !== null && workspace.agentStatus !== "working")
	) {
		return { kind: "you", needs };
	}
	const queued = checks.find((check) => check.state === "queued");
	if (queued) return { kind: "queued", check: queued };
	const running = checks.find(
		(check) => check.state === "running" && !check.stale,
	);
	if (running) return { kind: "check-running", check: running };
	const stale = checks.find((check) => check.stale);
	if (stale && workspace.agentStatus !== "working") {
		return { kind: "stale-check", check: stale };
	}
	if (workspace.agentStatus === "working") {
		const sinceMs =
			workspace.lastAgentEventAt === null
				? 0
				: now - workspace.lastAgentEventAt;
		return sinceMs >= NO_STEP_AFTER_MS
			? { kind: "no-step", sinceMs }
			: { kind: "working" };
	}
	if (workspace.agentStatus === "review") return { kind: "review" };
	return { kind: "idle" };
}

function deriveActivity(
	session: WorkspaceSessionStatus["session"],
	now: number,
): SessionActivity | null {
	if (!session) return null;
	if (session.unreadable) return { unreadable: true };
	const { plan, phase, step, needs, role, updatedAt } = session.value;
	const reportedAt = Date.parse(updatedAt);
	const age = Number.isNaN(reportedAt) ? null : now - reportedAt;
	return {
		unreadable: false,
		plan: plan ?? null,
		phase: phase ?? null,
		step: step ?? null,
		needs: needs?.trim() || null,
		isVoorman: role === VOORMAN_ROLE,
		updatedAt,
		staleForMs: age !== null && age > STALE_ACTIVITY_AFTER_MS ? age : null,
	};
}

function markStaleChecks(
	checks: ChecksStatus["checks"],
	now: number,
): SessionCheck[] {
	return checks.map((check) => {
		const since = check.since ? Date.parse(check.since) : Number.NaN;
		return {
			...check,
			stale:
				check.state === "running" &&
				!Number.isNaN(since) &&
				now - since > STALE_CHECK_AFTER_MS,
		};
	});
}

function latestTerminalId(
	terminals: SessionSourceWorkspace["seenMarks"]["terminals"],
): string | null {
	let latest: (typeof terminals)[number] | null = null;
	for (const terminal of terminals) {
		if (!latest || terminal.lastEventAt > latest.lastEventAt) latest = terminal;
	}
	return latest?.terminalId ?? null;
}

/**
 * One row per local workspace of the given project, most urgent first and,
 * within the same urgency, the most recently active first.
 */
export function deriveSessionRows(
	input: {
		projectId: string | null;
		workspaces: SessionSourceWorkspace[];
		statuses: Map<string, WorkspaceSessionStatus>;
		portsByWorkspaceId: Map<string, DashboardSidebarPort[]>;
		/** Open questions per workspace. */
		questionCounts?: Map<string, number>;
		/** Workspaces whose answers were just sent. */
		continuing?: ReadonlySet<string>;
	},
	now: number,
): SessionRow[] {
	if (input.projectId === null) return [];
	const rows = input.workspaces
		.filter(
			(workspace) =>
				workspace.projectId === input.projectId &&
				workspace.hostType === "local-device",
		)
		.map((workspace): SessionRow => {
			const status = input.statuses.get(workspace.id);
			const checksFile = status?.checks;
			const checks =
				checksFile?.unreadable === false
					? markStaleChecks(checksFile.value.checks, now)
					: [];
			const activity = deriveActivity(status?.session, now);
			const needs = activity && !activity.unreadable ? activity.needs : null;
			return {
				workspaceId: workspace.id,
				name: workspace.name,
				branch: workspace.branch,
				agentStatus: workspace.agentStatus,
				lastAgentEventAt: workspace.lastAgentEventAt,
				agentTerminalId: latestTerminalId(workspace.seenMarks.terminals),
				waitingOn: deriveWaitingOn(
					workspace,
					checks,
					{
						open: input.questionCounts?.get(workspace.id) ?? 0,
						continuing: input.continuing?.has(workspace.id) ?? false,
					},
					needs,
					now,
				),
				activity,
				checks: !checksFile
					? null
					: checksFile.unreadable
						? "unreadable"
						: checks,
				worktree: status?.worktree ?? null,
				ports: input.portsByWorkspaceId.get(workspace.id) ?? [],
			};
		});
	return rows.sort(
		(a, b) =>
			WAITING_ORDER[a.waitingOn.kind] - WAITING_ORDER[b.waitingOn.kind] ||
			(b.lastAgentEventAt ?? 0) - (a.lastAgentEventAt ?? 0),
	);
}
