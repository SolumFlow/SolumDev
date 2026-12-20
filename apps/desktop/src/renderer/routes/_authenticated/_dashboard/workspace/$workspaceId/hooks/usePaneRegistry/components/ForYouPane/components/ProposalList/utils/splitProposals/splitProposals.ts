import type { ListedProposal } from "../../../../hooks/useProposals";

const DECIDED_SHOWN_MS = 7 * 24 * 60 * 60 * 1000;

/** What still asks for a decision, and what was decided in the last week or waits to be confirmed. */
export function splitProposals(
	proposals: readonly ListedProposal[],
	now: number,
): { open: ListedProposal[]; decided: ListedProposal[] } {
	const open: ListedProposal[] = [];
	const decided: ListedProposal[] = [];
	for (const listed of proposals) {
		const { pending, state, proposal } = listed;
		if (pending && pending.decision !== "discuss") decided.push(listed);
		else if (state === "open" || state === "discuss") open.push(listed);
		else if (
			proposal.decidedAt &&
			now - Date.parse(proposal.decidedAt) < DECIDED_SHOWN_MS
		)
			decided.push(listed);
	}
	return { open, decided };
}
