import { Trans } from "@lingui/react/macro";
import type { ListedProposal } from "../../../../hooks/useProposals";
import { ProposalDecisionText } from "../../../ProposalDecisionText";
import { ToneChip } from "../../../ToneChip";
import { UndoChoiceButton } from "../../../UndoChoiceButton";

/** A proposal with its decision, and whether that is confirmed. */
export function DecidedProposalRow({
	listed: { proposal, pending },
	onUndo,
}: {
	listed: ListedProposal;
	onUndo: () => void;
}) {
	const decision = pending?.decision ?? proposal.decision;
	if (!decision) return null;
	return (
		<li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-border border-b px-4 py-2">
			<span className="min-w-0 flex-[1_1_200px] text-[13px] font-semibold">
				{proposal.title}
			</span>
			<ToneChip
				tone={pending ? "busy" : "ok"}
				wrap
				className="h-auto min-h-[22px] whitespace-normal"
			>
				{pending && (
					<>
						<Trans>Not confirmed yet</Trans> ·{" "}
					</>
				)}
				<ProposalDecisionText
					decision={decision}
					answer={pending?.answer}
					reason={pending?.reason}
					revisitAt={pending ? pending.revisitAt : proposal.revisitAt}
					revisitWhen={pending ? pending.revisitWhen : proposal.revisitWhen}
				/>
			</ToneChip>
			{pending && <UndoChoiceButton choice={pending} onUndo={onUndo} />}
		</li>
	);
}
