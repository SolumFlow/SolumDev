import { Trans } from "@lingui/react/macro";
import { usePullRequestActions } from "../../../../../../providers/PullRequestActionsProvider";
import { MergeControls } from "../../../../../PullRequestLine/components/MergeControls";
import { RepairControls } from "../../../../../PullRequestLine/components/RepairControls";
import type { OpenPullRequest } from "../../utils/sortOpenPullRequests";

interface PullRequestRowActionProps {
	item: OpenPullRequest;
	now: number;
}

/** The one thing a row offers: merge a green PR, or have a red one repaired or tested again. */
export function PullRequestRowAction({ item, now }: PullRequestRowActionProps) {
	const actions = usePullRequestActions();
	if (!actions) return null;
	const { pr } = item;
	const merge = actions.mergeOf(pr);
	if (merge?.canMerge) {
		return (
			<MergeControls
				pr={pr}
				state={merge}
				actions={actions}
				now={now}
				show="buttons"
				quiet
			/>
		);
	}
	const repair = actions.stateOf(pr);
	if (!repair) return null;
	if (item.sharedCause && repair.repair.kind === "offer") {
		return (
			<span className="text-xs text-muted-foreground">
				<Trans>Same cause, see above</Trans>
			</span>
		);
	}
	return (
		<RepairControls
			pr={pr}
			state={repair}
			actions={actions}
			now={now}
			show="primary"
		/>
	);
}
