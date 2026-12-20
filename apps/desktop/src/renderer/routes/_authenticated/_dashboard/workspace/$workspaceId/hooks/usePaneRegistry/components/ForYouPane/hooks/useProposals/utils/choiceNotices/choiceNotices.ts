import type {
	DecideAnswer,
	ListedProposal,
	Proposal,
} from "../../useProposals";

/** Why a choice of the user did not become the decision. */
export interface ChoiceNotice {
	proposalId: string;
	title: string;
	kind:
		| "already-decided"
		| "changed"
		| "gone"
		| "not-allowed"
		| "date-passed"
		| "other-choice-waits"
		| "too-late-to-undo";
	/** The decision that stands, for `already-decided`. */
	proposal?: Proposal;
}

/** A choice that waited and is gone without becoming the decision; the host sends it with no window to tell. */
export function noticesBetween(
	before: readonly ListedProposal[],
	after: readonly ListedProposal[],
): ChoiceNotice[] {
	return before.flatMap(({ proposal: old, pending }): ChoiceNotice[] => {
		if (!pending) return [];
		const { proposalId, title } = old;
		const now = after.find((one) => one.proposal.proposalId === proposalId);
		if (!now) return [{ proposalId, title, kind: "gone" }];
		const { proposal, state } = now;
		if (now.pending || proposal.decisionCommandId === pending.commandId) {
			return [];
		}
		// Compare with the choice, not with `old`: that may already hold the change.
		if (
			state !== "open" &&
			(state !== "discuss" || pending.decision === "discuss")
		) {
			return [{ proposalId, title, kind: "already-decided", proposal }];
		}
		if (
			proposal.revision !== pending.expectedRevision ||
			proposal.generation !== pending.generation
		) {
			return [{ proposalId, title, kind: "changed" }];
		}
		return proposal.canDecide
			? []
			: [{ proposalId, title, kind: "not-allowed" }];
	});
}

const KIND_OF_ANSWER: Record<
	Exclude<DecideAnswer["kind"], "confirmed" | "pending">,
	ChoiceNotice["kind"]
> = {
	already_decided: "already-decided",
	stale_revision: "changed",
	stale_generation: "changed",
	gone: "gone",
	unknown_proposal: "gone",
	forbidden: "not-allowed",
	date_passed: "date-passed",
	other_choice_waits: "other-choice-waits",
};

/** Null when the choice was stored or confirmed. */
export function noticeOfAnswer(
	{ proposalId, title }: Proposal,
	answer: DecideAnswer,
): ChoiceNotice | null {
	if (answer.kind === "confirmed" || answer.kind === "pending") return null;
	return {
		proposalId,
		title,
		kind: KIND_OF_ANSWER[answer.kind],
		...(answer.kind === "already_decided" ? { proposal: answer.proposal } : {}),
	};
}
