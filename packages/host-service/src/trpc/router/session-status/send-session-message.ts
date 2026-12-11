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
