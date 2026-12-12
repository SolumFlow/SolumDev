import { z } from "zod";
import { matchesAgentBinding } from "./matches-agent-binding";
import type { TerminalAgentStore } from "./store";
import type { TerminalAgentBinding } from "./types";

/**
 * Which agent start a question, action or report belongs to. A reply goes
 * to that start only: a new agent in the same terminal never receives it.
 */
export const agentStartSchema = z.object({
	agentId: z.string().min(1),
	launchId: z.string().min(1).optional(),
	startedAt: z.number(),
});

export type AgentStart = z.infer<typeof agentStartSchema>;

interface DeliveryTarget {
	workspaceId: string;
	terminalId: string;
	/** Null: no agent ran when it was made, so nobody may get the reply. Absent: made before starts were kept. */
	agent?: AgentStart | null;
}

type AgentLookup = Pick<TerminalAgentStore, "getChatOrTerminalAgent">;

export function liveAgentStart(
	store: AgentLookup,
	terminalId: string,
): AgentStart | undefined {
	const binding = store.getChatOrTerminalAgent(terminalId);
	if (!binding || binding.endedAt !== undefined) return undefined;
	return {
		agentId: binding.agentId,
		...(binding.launchId ? { launchId: binding.launchId } : {}),
		startedAt: binding.startedAt,
	};
}

/** Undefined for a record written before the start was kept. */
export function expectedAgentOf(
	target: DeliveryTarget,
): TerminalAgentBinding | undefined {
	if (!target.agent) return undefined;
	return {
		terminalId: target.terminalId,
		workspaceId: target.workspaceId,
		agentId: target.agent.agentId as TerminalAgentBinding["agentId"],
		...(target.agent.launchId ? { launchId: target.agent.launchId } : {}),
		startedAt: target.agent.startedAt,
		lastEventAt: target.agent.startedAt,
		lastEventType: "",
	};
}

/** True when the agent the record belongs to still runs in its terminal. */
export function isRecordedAgentLive(
	store: AgentLookup,
	target: DeliveryTarget,
): boolean {
	if (target.agent === null) return false;
	const current = store.getChatOrTerminalAgent(target.terminalId);
	if (!current || current.endedAt !== undefined) return false;
	const expected = expectedAgentOf(target);
	return expected === undefined || matchesAgentBinding(current, expected);
}
