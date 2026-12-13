import { useMemo } from "react";
import { useTabAppearances } from "../../../SessionsPane/hooks/useTabAppearances";
import type { CheckQueueState } from "../../hooks/useCheckQueue";
import type { PlannerBoardState } from "../../hooks/usePlannerBoard";
import type { VoormanBoard } from "../../hooks/useVoormanBoard";
import { PullRequestActionsProvider } from "../../providers/PullRequestActionsProvider";
import { mergeState } from "../../utils/mergeState";
import { repairSessionsOf } from "../../utils/repairState";
import {
	CheckQueue,
	type CheckQueueProps,
	type OpenPullRequest,
	sharedCausesOf,
} from "../CheckQueue";
import { openPullRequestsOf } from "../CheckQueue/utils/openPullRequestsOf";

interface ChecksTabProps {
	checkQueue: CheckQueueState;
	voorman: VoormanBoard;
	planner: PlannerBoardState;
	projectId: string | null;
	plans: Parameters<typeof openPullRequestsOf>[0];
	rows: Parameters<typeof repairSessionsOf>[0];
	voormanAlive: boolean;
	now: number;
	sessionOf: CheckQueueProps["sessionOf"];
	onOpenPlan: (planKey: string) => void;
}

/** The Checks tab of the overview: the queue, the open PRs of every plan, and what each PR can do. */
export function ChecksTab({
	checkQueue,
	voorman,
	planner,
	projectId,
	plans,
	rows,
	voormanAlive,
	now,
	sessionOf,
	onOpenPlan,
}: ChecksTabProps) {
	const tabLook = useTabAppearances();
	const repairSessions = useMemo(() => repairSessionsOf(rows), [rows]);
	const requests = voorman.data?.requests;
	const round = voorman.data?.assessment ?? null;
	const open = useMemo(() => openPullRequestsOf(plans), [plans]);
	const causes = useMemo(
		() =>
			sharedCausesOf(
				planner,
				projectId,
				new Set(
					open
						.filter((item) => item.pr.checks === "failed")
						.map((item) => item.pr.number),
				),
			),
		[planner, projectId, open],
	);
	const pullRequests = useMemo<OpenPullRequest[]>(() => {
		const shared = new Set(causes.flatMap((cause) => cause.numbers));
		return open.map((item) => ({
			...item,
			canMerge: !!mergeState({
				pr: item.pr,
				round,
				requests: requests ?? [],
				voormanAlive,
				now,
			})?.canMerge,
			sharedCause: shared.has(item.pr.number),
		}));
	}, [open, causes, round, requests, voormanAlive, now]);
	const status = checkQueue.status;
	const allowed = status?.state === "allowed" ? status : null;
	return (
		<PullRequestActionsProvider
			sessions={repairSessions}
			requests={requests ?? []}
			retests={checkQueue.reading?.retests ?? []}
			voormanAlive={voormanAlive}
			canRetestLocally={!!allowed?.canRetest}
			askVoorman={voorman.request}
			round={round}
			now={now}
			retestInQueue={checkQueue.retest}
			openLog={
				allowed?.canShowLog ? (logId) => void checkQueue.openLog(logId) : null
			}
			lookOf={tabLook}
		>
			<CheckQueue
				pullRequests={pullRequests}
				causes={causes}
				status={status}
				reading={checkQueue.reading}
				readError={checkQueue.readError}
				now={now}
				pending={checkQueue.pending}
				onAllow={checkQueue.allow}
				onRetry={checkQueue.retryStatus}
				onChange={(change) => void checkQueue.change(change)}
				onOpenLog={(logId) => void checkQueue.openLog(logId)}
				sessionOf={sessionOf}
				onOpenPlan={onOpenPlan}
			/>
		</PullRequestActionsProvider>
	);
}
