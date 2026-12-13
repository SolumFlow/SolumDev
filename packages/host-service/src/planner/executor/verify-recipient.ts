import { matchesAgentBinding } from "../../terminal-agents/matches-agent-binding";
import type { TerminalAgentStore } from "../../terminal-agents/store";
import type { TerminalAgentBinding } from "../../terminal-agents/types";
import type { Assignment } from "../store/assignments";
import { saveDraft } from "../store/drafts";
import type { PlannerDatabase } from "../store/planner-database";

export type RecipientProblem =
	| "recipient-unknown"
	| "recipient-gone"
	| "recipient-changed"
	| "wrong-project"
	| "wrong-workspace"
	| "wrong-assignment";

export type RecipientCheck =
	| { ok: true }
	| { ok: false; problem: RecipientProblem };

type AgentLookup = Pick<TerminalAgentStore, "getChatOrTerminalAgent">;

export interface DeliveryTarget {
	projectId: string;
	workspaceId: string;
	assignmentId: string;
}

/**
 * Project, workspace, the original assignment and the agent session must all match before
 * anything is resumed or sent. Both `launchId` and `agentSessionId` are required, so a new
 * agent in the same terminal and workspace never gets an old message.
 */
export function verifyRecipient(
	store: AgentLookup,
	assignment: Assignment,
	target: DeliveryTarget,
): RecipientCheck {
	if (target.assignmentId !== assignment.id) {
		return { ok: false, problem: "wrong-assignment" };
	}
	if (target.projectId !== assignment.projectId) {
		return { ok: false, problem: "wrong-project" };
	}
	const recipient = assignment.recipient;
	if (!recipient?.launchId || !recipient.agentSessionId) {
		return { ok: false, problem: "recipient-unknown" };
	}
	if (target.workspaceId !== recipient.workspaceId) {
		return { ok: false, problem: "wrong-workspace" };
	}
	const current = store.getChatOrTerminalAgent(recipient.terminalId);
	if (!current || current.endedAt !== undefined) {
		return { ok: false, problem: "recipient-gone" };
	}
	const expected: TerminalAgentBinding = {
		terminalId: recipient.terminalId,
		workspaceId: recipient.workspaceId,
		agentId: recipient.agentId as TerminalAgentBinding["agentId"],
		launchId: recipient.launchId,
		agentSessionId: recipient.agentSessionId,
		startedAt: recipient.startedAt,
		lastEventAt: recipient.startedAt,
		lastEventType: "",
	};
	return matchesAgentBinding(current, expected)
		? { ok: true }
		: { ok: false, problem: "recipient-changed" };
}

/** Sends only to the verified recipient; otherwise the message is kept as a draft with the reason. */
export async function deliverOrKeepDraft(args: {
	db: PlannerDatabase;
	store: AgentLookup;
	assignment: Assignment;
	target: DeliveryTarget;
	kind: string;
	body: string;
	now: number;
	send: () => Promise<void>;
}): Promise<RecipientCheck> {
	const check = verifyRecipient(args.store, args.assignment, args.target);
	if (!check.ok) {
		saveDraft(
			args.db,
			{
				assignmentId: args.assignment.id,
				projectId: args.assignment.projectId,
				kind: args.kind,
				body: args.body,
				reason: check.problem,
			},
			args.now,
		);
		return check;
	}
	await args.send();
	return check;
}
