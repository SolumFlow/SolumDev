import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import type { ChoiceNotice } from "../../../../hooks/useProposals";
import { ProposalDecisionText } from "../../../ProposalDecisionText";
import { ProposalBanner } from "../ProposalBanner";

function NoticeText({ notice }: { notice: ChoiceNotice }) {
	switch (notice.kind) {
		case "already-decided":
			return (
				<>
					<Trans>Already decided, so your choice was not used.</Trans>{" "}
					{notice.proposal?.decidedBy && `${notice.proposal.decidedBy}: `}
					{notice.proposal?.decision && (
						<ProposalDecisionText
							decision={notice.proposal.decision}
							revisitAt={notice.proposal.revisitAt}
							revisitWhen={notice.proposal.revisitWhen}
							answer={notice.proposal.answer}
						/>
					)}
				</>
			);
		case "changed":
			return (
				<Trans>
					The proposal changed while you chose, so your choice was not used.
					Read it again and choose once more.
				</Trans>
			);
		case "gone":
			return <Trans>This proposal no longer exists.</Trans>;
		case "not-allowed":
			return (
				<Trans>
					You may read this proposal but not decide on it. Your choice was not
					used.
				</Trans>
			);
		case "date-passed":
			return <Trans>That date has passed. Choose a later one.</Trans>;
		case "other-choice-waits":
			return (
				<Trans>
					An earlier choice for this proposal may already have arrived. Wait
					until it is confirmed.
				</Trans>
			);
		case "too-late-to-undo":
			return (
				<Trans>
					Your choice was already sent, so it cannot be undone here.
				</Trans>
			);
	}
}

/** Says why a choice of the user did not become the decision. */
export function ChoiceNoticeBanner({
	notice,
	onDismiss,
}: {
	notice: ChoiceNotice;
	onDismiss: () => void;
}) {
	return (
		<ProposalBanner
			tone="info"
			action={
				<Button size="xs" variant="outline" onClick={onDismiss}>
					<Trans>Got it</Trans>
				</Button>
			}
		>
			<b className="font-semibold">{notice.title}</b>
			<br />
			<NoticeText notice={notice} />
		</ProposalBanner>
	);
}
