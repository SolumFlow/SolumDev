import { voormanAgentSession } from "../agentSessions";
import type { SessionCheck, SessionRow } from "../deriveSessionRows";
import { isVoormanAlive } from "../isVoormanAlive";

export interface AvailableSessionActions {
	/** The agent is quiet and has a plan to go on with. */
	continue: boolean;
	/** A message can go to the agent without cutting into its work. */
	message: boolean;
	/** The first check that says running but has gone quiet, and since when. */
	fetchResult: { check: SessionCheck; quietSince: number } | null;
	askVoorman: boolean;
	/** Nothing can be lost: clean, pushed, quiet and without a server. */
	cleanUp: boolean;
}

export function availableSessionActions(
	row: SessionRow,
	voorman: SessionRow | null,
	now: number,
): AvailableSessionActions {
	const activity =
		row.activity && !row.activity.unreadable ? row.activity : null;
	const quietAgent =
		row.agentSessions.length === 1 && row.agentStatus !== "working";
	const busyWithAnswers =
		row.waitingOn.kind === "questions" || row.waitingOn.kind === "continuing";
	const checks = Array.isArray(row.checks) ? row.checks : [];
	const worktree = row.worktree;
	const staleCheck = checks.find(
		(check) =>
			check.stale && check.since && !Number.isNaN(Date.parse(check.since)),
	);
	return {
		continue:
			quietAgent &&
			(row.agentStatus === "review" || row.agentStatus === "idle") &&
			activity?.plan != null &&
			!busyWithAnswers,
		message: quietAgent && !busyWithAnswers,
		fetchResult:
			quietAgent && staleCheck?.since
				? { check: staleCheck, quietSince: Date.parse(staleCheck.since) }
				: null,
		askVoorman:
			voorman !== null &&
			voorman.workspaceId !== row.workspaceId &&
			voormanAgentSession(voorman) !== null &&
			isVoormanAlive(voorman, now),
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
