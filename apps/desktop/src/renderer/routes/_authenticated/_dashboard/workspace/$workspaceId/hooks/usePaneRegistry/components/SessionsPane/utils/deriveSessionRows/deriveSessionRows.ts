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

export type SessionCheck = ChecksStatus["checks"][number];

export type WaitingOn =
	| { kind: "questions"; count: number; failed: boolean }
	| { kind: "continuing" }
	| { kind: "you" }
	| { kind: "failed" }
	| { kind: "no-step"; sinceMs: number }
	| { kind: "queued"; check: SessionCheck }
	| { kind: "check-running"; check: SessionCheck }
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
	now: number,
): WaitingOn {
	if (questions.open > 0) {
		return {
			kind: "questions",
			count: questions.open,
			failed: workspace.agentStatus === "failed",
		};
	}
	if (questions.continuing) return { kind: "continuing" };
	if (workspace.agentStatus === "permission") return { kind: "you" };
	if (workspace.agentStatus === "failed") return { kind: "failed" };
	const queued = checks.find((check) => check.state === "queued");
	if (queued) return { kind: "queued", check: queued };
	const running = checks.find((check) => check.state === "running");
	if (running) return { kind: "check-running", check: running };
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
	const { plan, phase, step, updatedAt } = session.value;
	const reportedAt = Date.parse(updatedAt);
	const age = Number.isNaN(reportedAt) ? null : now - reportedAt;
	return {
		unreadable: false,
		plan: plan ?? null,
		phase: phase ?? null,
		step: step ?? null,
		updatedAt,
		staleForMs: age !== null && age > STALE_ACTIVITY_AFTER_MS ? age : null,
	};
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
				checksFile?.unreadable === false ? checksFile.value.checks : [];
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
					now,
				),
				activity: deriveActivity(status?.session, now),
				checks: !checksFile
					? null
					: checksFile.unreadable
						? "unreadable"
						: checksFile.value.checks,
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
