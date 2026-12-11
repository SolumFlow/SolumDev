import type { SessionCheck, SessionRow } from "../deriveSessionRows";

export interface AvailableSessionActions {
	/** The agent is quiet and has a plan to go on with. */
	continue: boolean;
	/** A message can go to the agent without cutting into its work. */
	message: boolean;
	/** The first check that says running but has gone quiet. */
	fetchResult: SessionCheck | null;
	askVoorman: boolean;
	/** Nothing can be lost: clean, pushed, quiet and without a server. */
	cleanUp: boolean;
}

export function availableSessionActions(
	row: SessionRow,
	voorman: SessionRow | null,
): AvailableSessionActions {
	const activity =
		row.activity && !row.activity.unreadable ? row.activity : null;
	const quietAgent =
		row.agentTerminalId !== null && row.agentStatus !== "working";
	const busyWithAnswers =
		row.waitingOn.kind === "questions" || row.waitingOn.kind === "continuing";
	const checks = Array.isArray(row.checks) ? row.checks : [];
	const worktree = row.worktree;
	return {
		continue:
			quietAgent &&
			(row.agentStatus === "review" || row.agentStatus === "idle") &&
			activity?.plan != null &&
			!busyWithAnswers,
		message: quietAgent && !busyWithAnswers,
		fetchResult: quietAgent
			? (checks.find((check) => check.stale) ?? null)
			: null,
		askVoorman:
			voorman !== null &&
			voorman.workspaceId !== row.workspaceId &&
			voorman.agentTerminalId !== null,
		cleanUp:
			worktree !== null &&
			worktree.uncommitted === 0 &&
			worktree.unpushed === 0 &&
			worktree.hasUpstream &&
			row.agentStatus === "idle" &&
			row.ports.length === 0 &&
			!activity?.isVoorman,
	};
}
