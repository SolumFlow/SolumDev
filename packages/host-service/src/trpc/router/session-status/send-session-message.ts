import type {
	TerminalSessionError,
	TerminalSessionErrorKind,
} from "../../../terminal/terminal";
import { toTerminalSessionError } from "../terminal/errors";

export const SESSION_GONE_KINDS = new Set<TerminalSessionErrorKind>([
	"SESSION_NOT_FOUND",
	"SESSION_EXITED",
	"SESSION_NOT_ACTIVE",
	"WORKSPACE_NOT_FOUND",
	"WORKTREE_GONE",
]);

export type SessionMessageResult =
	| { status: "sent" }
	| { status: "session-gone"; message: string };

/**
 * Types one message into the agent of a terminal and submits it. A terminal
 * without a running agent gets nothing: the text would land in a shell.
 */
export async function sendSessionMessage(deps: {
	agentRunning: boolean;
	send: () => Promise<{ success: true } | TerminalSessionError>;
}): Promise<SessionMessageResult> {
	if (!deps.agentRunning) {
		return {
			status: "session-gone",
			message: "No agent is running in this terminal any more",
		};
	}
	const sent = await deps.send();
	if ("error" in sent) {
		if (SESSION_GONE_KINDS.has(sent.kind)) {
			return { status: "session-gone", message: sent.error };
		}
		throw toTerminalSessionError(sent);
	}
	return { status: "sent" };
}

const REMEMBER_REQUEST_MS = 10 * 60_000;

/**
 * Runs one delivery per request id: a second click, or a retry after a lost
 * answer, gets the first outcome instead of a second message.
 */
export function createDeliveryOnce(now: () => number = Date.now) {
	const seen = new Map<
		string,
		{ at: number; outcome: Promise<SessionMessageResult> }
	>();
	return (
		requestId: string,
		deliver: () => Promise<SessionMessageResult>,
	): Promise<SessionMessageResult> => {
		const at = now();
		for (const [id, entry] of seen) {
			if (at - entry.at > REMEMBER_REQUEST_MS) seen.delete(id);
		}
		const known = seen.get(requestId);
		if (known) return known.outcome;
		const outcome = deliver();
		seen.set(requestId, { at, outcome });
		outcome.catch(() => seen.delete(requestId));
		return outcome;
	};
}
