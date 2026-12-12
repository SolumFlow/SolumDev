import type { PlanRecipient } from "../../../../../../utils/planRecipients";

/** One agent start in one terminal: a new agent there gets a new key. */
export function recipientKey(
	recipient: Pick<PlanRecipient, "terminalId" | "agent">,
): string {
	const { launchId, startedAt } = recipient.agent;
	return `${recipient.terminalId}:${launchId ?? startedAt}`;
}
