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
	return before.flatMap((old): ChoiceNotice[] => {
		if (!old.pending) return [];
		const { proposalId, title } = old.proposal;
		const now = after.find((one) => one.proposal.proposalId === proposalId);
		if (!now) return [{ proposalId, title, kind: "gone" }];
		const { proposal } = now;
		if (now.pending || proposal.decisionCommandId === old.pending.commandId) {
			return [];
		}
		if (
			proposal.decision &&
			proposal.decisionCommandId !== old.proposal.decisionCommandId
		) {
			return [{ proposalId, title, kind: "already-decided", proposal }];
		}
		if (
			proposal.revision !== old.proposal.revision ||
			proposal.generation !== old.proposal.generation
		) {
			return [{ proposalId, title, kind: "changed" }];
		}
		return old.proposal.canDecide && !proposal.canDecide
			? [{ proposalId, title, kind: "not-allowed" }]
			: [];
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
