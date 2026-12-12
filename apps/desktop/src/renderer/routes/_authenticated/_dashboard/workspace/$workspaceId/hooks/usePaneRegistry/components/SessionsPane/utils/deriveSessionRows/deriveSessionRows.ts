import type { DashboardSidebarPort } from "renderer/routes/_authenticated/_dashboard/components/DashboardSidebar/hooks/useDashboardSidebarPortsData";
import type { PaneStatus } from "shared/tabs-types";
import type { WorkspaceSessionStatus } from "../../hooks/useSessionStatus";
import {
	type AgentStart,
	agentStartOf,
	type LiveAgent,
	ranBefore,
	sameAgentStart,
} from "../agentSessions";

type ReadStatus<T> =
	Extract<NonNullable<T>, { unreadable: false }> extends {
		value: infer V;
	}
		? V
		: never;
type ChecksStatus = ReadStatus<WorkspaceSessionStatus["checks"]>;
type WorktreeSummary = NonNullable<WorkspaceSessionStatus["worktree"]>;
/** One terminal's own status file. A host from before these files sends none. */
export type TerminalReport = NonNullable<
	WorkspaceSessionStatus["terminals"]
>[number];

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
			phase: {
				current: number;
				total: number | null;
				name?: string | null;
			} | null;
			step: string | null;
			needs: string | null;
			isVoorman: boolean;
			updatedAt: string;
			/** Set when the agent last reported more than two hours ago. */
			staleForMs: number | null;
	  };

/** One agent that runs in a terminal of the workspace now. */
export interface AgentSession {
	terminalId: string;
	agent: AgentStart;
	/** 1-based among the agents of the workspace; null when it is the only one. */
	number: number | null;
	/** The terminal's own status file, when this agent start wrote it. */
	report: TerminalReport | null;
	/** What it works on: its own report, else the workspace status it already ran under. */
	activity: SessionActivity | null;
}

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
	/** Each terminal's own status file, with the agent start that wrote it. */
	terminals: TerminalReport[];
	/** The agents that run in it now, oldest first; empty until the host said. */
	agentSessions: AgentSession[];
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

interface ReportedStatus {
	plan?: string | null;
	phase?: {
		current: number;
		total?: number | null;
		name?: string | null;
	} | null;
	step?: string | null;
	needs?: string | null;
	role?: string | null;
	updatedAt: string;
}

function deriveActivity(
	session:
		| { unreadable: true }
		| { unreadable: false; value: ReportedStatus }
		| undefined,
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
		phase: phase
			? { current: phase.current, total: phase.total ?? null, name: phase.name }
			: null,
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

function deriveAgentSessions(
	agents: LiveAgent[],
	reports: TerminalReport[],
	workspaceActivity: SessionActivity | null,
	now: number,
): AgentSession[] {
	const sorted = [...agents].sort((a, b) => a.startedAt - b.startedAt);
	return sorted.map((agent, index) => {
		const report =
			reports.find(
				(item) =>
					item.terminalId === agent.terminalId &&
					item.agent !== null &&
					sameAgentStart(item.agent, agent),
			) ?? null;
		const inherited =
			workspaceActivity &&
			!workspaceActivity.unreadable &&
			ranBefore(agent, workspaceActivity.updatedAt)
				? workspaceActivity
				: null;
		return {
			terminalId: agent.terminalId,
			agent: agentStartOf(agent),
			number: sorted.length > 1 ? index + 1 : null,
			report,
			activity: report
				? deriveActivity({ unreadable: false, value: report }, now)
				: inherited,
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
		/** The agents that run now; absent until the host said. */
		agents?: LiveAgent[];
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
				terminals: status?.terminals ?? [],
				agentSessions: deriveAgentSessions(
					(input.agents ?? []).filter(
						(agent) => agent.workspaceId === workspace.id,
					),
					status?.terminals ?? [],
					activity,
					now,
				),
			};
		});
	return rows.sort(
		(a, b) =>
			WAITING_ORDER[a.waitingOn.kind] - WAITING_ORDER[b.waitingOn.kind] ||
			(b.lastAgentEventAt ?? 0) - (a.lastAgentEventAt ?? 0),
	);
}
