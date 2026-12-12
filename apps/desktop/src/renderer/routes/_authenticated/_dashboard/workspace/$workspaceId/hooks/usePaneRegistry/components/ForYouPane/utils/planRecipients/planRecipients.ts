import {
	type AgentStart,
	agentStartOf,
	type LiveAgent,
	ranBefore,
	sameAgentStart,
	voormanAgentSession,
} from "../../../SessionsPane/utils/agentSessions";
import type {
	SessionRow,
	TerminalReport,
} from "../../../SessionsPane/utils/deriveSessionRows";
import { VOORMAN_ROLE } from "../../../SessionsPane/utils/deriveSessionRows";
import type {
	ActionInput,
	ModelPlan,
	QuestionSetInput,
} from "../buildForYouModel";

export type { AgentStart, LiveAgent };

export interface PlanRecipient {
	workspaceId: string;
	workspaceName: string;
	terminalId: string;
	agent: AgentStart;
	/** Its status file names this plan; else the user may still pick it. */
	confirmed: boolean;
	/** The phase its status file names, for a confirmed recipient. */
	phase: number | null;
	/** 1-based among the agents of its workspace; null when it is the only one. */
	terminalNumber: number | null;
}

export interface PlanRecipients {
	/** Confirmed first. Never the voorman, never a session of another plan. */
	sessions: PlanRecipient[];
	/** The one confirmed session, chosen under the text box. */
	defaultTerminalId: string | null;
}

type AnyModelPlan = Pick<ModelPlan<ActionInput, QuestionSetInput>, "plan">;

/** The terminal's own status file, when this agent start wrote it. */
function ownReport(row: SessionRow, agent: LiveAgent): TerminalReport | null {
	return (
		row.terminals.find(
			(report) =>
				report.terminalId === agent.terminalId &&
				report.agent !== null &&
				sameAgentStart(report.agent, agent),
		) ?? null
	);
}

function workspaceFileSpeaksFor(row: SessionRow, agent: LiveAgent): boolean {
	return (
		row.activity?.unreadable === false &&
		ranBefore(agent, row.activity.updatedAt)
	);
}

type Claim =
	| { kind: "this-plan"; phase: number | null }
	| { kind: "other" }
	| { kind: "none" };

function claimOf(
	model: AnyModelPlan,
	row: SessionRow,
	agent: LiveAgent,
): Claim {
	const session = model.plan.sessions.find(
		(item) => item.workspaceId === row.workspaceId,
	);
	const report = ownReport(row, agent);
	if (report) {
		if (report.role === VOORMAN_ROLE) return { kind: "other" };
		const own = session?.terminals?.find(
			(item) =>
				item.terminalId === agent.terminalId &&
				sameAgentStart(item.agent, agent),
		);
		if (own) return { kind: "this-plan", phase: own.phase };
		return report.plan ? { kind: "other" } : { kind: "none" };
	}
	const activity =
		row.activity && !row.activity.unreadable ? row.activity : null;
	if (row.activity?.unreadable || activity?.isVoorman) return { kind: "other" };
	if (!activity?.plan || !workspaceFileSpeaksFor(row, agent)) {
		return { kind: "none" };
	}
	return session && session.statusFile !== false
		? { kind: "this-plan", phase: activity.phase?.current ?? null }
		: { kind: "other" };
}

/**
 * Who can get a message about this plan: the living agents of the project
 * whose own status names it, then those that name no plan.
 */
export function planRecipients(
	model: AnyModelPlan,
	rows: SessionRow[],
	agents: LiveAgent[],
): PlanRecipients {
	const rowById = new Map(rows.map((row) => [row.workspaceId, row]));
	const sessions: PlanRecipient[] = [];
	for (const [workspaceId, ofWorkspace] of groupByWorkspace(agents)) {
		const row = rowById.get(workspaceId);
		if (!row) continue;
		ofWorkspace.forEach((agent, index) => {
			const claim = claimOf(model, row, agent);
			if (claim.kind === "other") return;
			sessions.push({
				workspaceId,
				workspaceName: row.name,
				terminalId: agent.terminalId,
				agent: agentStartOf(agent),
				confirmed: claim.kind === "this-plan",
				phase: claim.kind === "this-plan" ? claim.phase : null,
				terminalNumber: ofWorkspace.length > 1 ? index + 1 : null,
			});
		});
	}
	sessions.sort(
		(a, b) =>
			Number(b.confirmed) - Number(a.confirmed) ||
			a.workspaceName.localeCompare(b.workspaceName) ||
			(a.terminalNumber ?? 0) - (b.terminalNumber ?? 0),
	);
	const confirmed = sessions.filter((session) => session.confirmed);
	return {
		sessions,
		defaultTerminalId:
			confirmed.length === 1 ? (confirmed[0]?.terminalId ?? null) : null,
	};
}

/** The voorman's own agent among the agents that run now. */
export function voormanRecipient(
	voorman: SessionRow | null,
	agents: LiveAgent[],
): PlanRecipient | null {
	if (!voorman) return null;
	const own = agents.filter(
		(agent) => agent.workspaceId === voorman.workspaceId,
	);
	const found = voormanAgentSession({
		agentTerminalId: voorman.agentTerminalId,
		activity: voorman.activity,
		agentSessions: own.map((agent) => ({
			terminalId: agent.terminalId,
			agent: agentStartOf(agent),
			report: ownReport(voorman, agent),
		})),
	});
	if (!found) return null;
	return {
		workspaceId: voorman.workspaceId,
		workspaceName: voorman.name,
		terminalId: found.terminalId,
		agent: found.agent,
		confirmed: true,
		phase: null,
		terminalNumber: null,
	};
}

function groupByWorkspace(agents: LiveAgent[]): Map<string, LiveAgent[]> {
	const groups = new Map<string, LiveAgent[]>();
	for (const agent of [...agents].sort((a, b) => a.startedAt - b.startedAt)) {
		const group = groups.get(agent.workspaceId) ?? [];
		group.push(agent);
		groups.set(agent.workspaceId, group);
	}
	return groups;
}
