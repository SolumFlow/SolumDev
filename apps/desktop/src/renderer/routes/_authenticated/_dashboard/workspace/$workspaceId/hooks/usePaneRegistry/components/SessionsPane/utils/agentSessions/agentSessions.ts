/** One agent start: a new agent in the same terminal is someone else. */
export interface AgentStart {
	agentId: string;
	launchId?: string;
	startedAt: number;
}

export interface LiveAgent extends AgentStart {
	workspaceId: string;
	terminalId: string;
}

export function sameAgentStart(a: AgentStart, b: AgentStart): boolean {
	if (a.agentId !== b.agentId) return false;
	return a.launchId !== undefined || b.launchId !== undefined
		? a.launchId === b.launchId
		: a.startedAt === b.startedAt;
}

export function agentStartOf(agent: AgentStart): AgentStart {
	return {
		agentId: agent.agentId,
		...(agent.launchId ? { launchId: agent.launchId } : {}),
		startedAt: agent.startedAt,
	};
}

/**
 * A status file written at `updatedAt` can speak for an agent only when that
 * agent already ran then: a later agent never wrote it.
 */
export function ranBefore(agent: AgentStart, updatedAt: string | undefined) {
	const writtenAt = Date.parse(updatedAt ?? "");
	return !Number.isNaN(writtenAt) && agent.startedAt <= writtenAt;
}

interface VoormanCandidate {
	agentTerminalId: string | null;
	activity:
		| { unreadable: true }
		| { unreadable: false; isVoorman: boolean; updatedAt: string }
		| null;
	agentSessions: {
		terminalId: string;
		agent: AgentStart;
		report: { role: string | null } | null;
	}[];
}

/**
 * The voorman's own agent in his workspace: the one whose terminal status
 * says so, else the one that already ran when he last reported.
 */
export function voormanAgentSession<T extends VoormanCandidate>(
	voorman: T,
): T["agentSessions"][number] | null {
	const byReport = voorman.agentSessions.find(
		(session) => session.report?.role === "voorman",
	);
	if (byReport) return byReport;
	const activity =
		voorman.activity && !voorman.activity.unreadable ? voorman.activity : null;
	if (!activity?.isVoorman) return null;
	const older = voorman.agentSessions.filter(
		(session) =>
			!session.report && ranBefore(session.agent, activity.updatedAt),
	);
	return (
		older.find((session) => session.terminalId === voorman.agentTerminalId) ??
		(older.length === 1 ? (older[0] ?? null) : null)
	);
}
