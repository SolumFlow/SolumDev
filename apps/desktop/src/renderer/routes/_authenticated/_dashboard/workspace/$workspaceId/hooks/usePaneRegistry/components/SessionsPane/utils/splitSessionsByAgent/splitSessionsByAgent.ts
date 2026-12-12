import type { SessionRow } from "../deriveSessionRows";

/** A row's id in the list: its workspace, and its terminal when it has several agents. */
export function sessionViewKey(row: SessionRow): string {
	const only = row.agentSessions.length === 1 ? row.agentSessions[0] : null;
	return only?.number != null
		? `${row.workspaceId}:${only.terminalId}`
		: row.workspaceId;
}

/**
 * One row per agent of a workspace with two or more agents, each with its
 * own terminal and what that agent reports; other workspaces stay one row.
 */
export function splitSessionsByAgent(rows: SessionRow[]): SessionRow[] {
	return rows.flatMap((row) =>
		row.agentSessions.length < 2
			? [row]
			: row.agentSessions.map((session) => ({
					...row,
					agentTerminalId: session.terminalId,
					activity: session.activity,
					agentSessions: [session],
				})),
	);
}
