import { type ReactNode, useMemo } from "react";
import { useTabAppearances } from "../../../SessionsPane/hooks/useTabAppearances";
import type { CheckQueueState } from "../../hooks/useCheckQueue";
import type { VoormanBoard } from "../../hooks/useVoormanBoard";
import { repairSessionsOf } from "../../utils/repairState";
import { PullRequestActionsProvider } from "../PullRequestActionsProvider";

interface OverviewPullRequestActionsProps {
	checkQueue: CheckQueueState;
	voorman: VoormanBoard;
	rows: Parameters<typeof repairSessionsOf>[0];
	voormanAlive: boolean;
	now: number;
	children: ReactNode;
}

/** What a pull request can do anywhere in the overview, over the sessions of every plan. */
export function OverviewPullRequestActions({
	checkQueue,
	voorman,
	rows,
	voormanAlive,
	now,
	children,
}: OverviewPullRequestActionsProps) {
	const tabLook = useTabAppearances();
	const repairSessions = useMemo(() => repairSessionsOf(rows), [rows]);
	const status = checkQueue.status;
	const allowed = status?.state === "allowed" ? status : null;
	return (
		<PullRequestActionsProvider
			sessions={repairSessions}
			requests={voorman.data?.requests ?? []}
			retests={checkQueue.reading?.retests ?? []}
			voormanAlive={voormanAlive}
			canRetestLocally={!!allowed?.canRetest}
			askVoorman={voorman.request}
			round={voorman.data?.assessment ?? null}
			now={now}
			retestInQueue={checkQueue.retest}
			openLog={
				allowed?.canShowLog ? (logId) => void checkQueue.openLog(logId) : null
			}
			lookOf={tabLook}
		>
			{children}
		</PullRequestActionsProvider>
	);
}
