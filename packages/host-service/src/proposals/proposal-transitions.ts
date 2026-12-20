import type { Decision, Proposal } from "./proposal-schema";

export type ProposalState = "open" | Decision;

const ALLOWED: Record<ProposalState, readonly Decision[]> = {
	open: ["plan", "later", "decline", "discuss"],
	discuss: ["plan", "later", "decline"],
	later: [],
	decline: [],
	plan: [],
};

/** A parked proposal is open again on its date. `today` is a local `YYYY-MM-DD`. */
export function proposalState(
	proposal: Pick<Proposal, "decision" | "revisitAt">,
	today: string,
): ProposalState {
	if (
		proposal.decision === "later" &&
		proposal.revisitAt &&
		proposal.revisitAt <= today
	) {
		return "open";
	}
	return proposal.decision ?? "open";
}

export function mayDecide(from: ProposalState, to: Decision): boolean {
	return ALLOWED[from].includes(to);
}

export function localDate(now: number): string {
	const date = new Date(now);
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
