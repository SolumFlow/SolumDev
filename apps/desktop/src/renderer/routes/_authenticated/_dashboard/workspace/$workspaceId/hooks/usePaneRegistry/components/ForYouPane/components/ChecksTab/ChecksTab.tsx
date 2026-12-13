import { useMemo } from "react";
import type { CheckQueueState } from "../../hooks/useCheckQueue";
import type { PlannerBoardState } from "../../hooks/usePlannerBoard";
import type { VoormanBoard } from "../../hooks/useVoormanBoard";
import { mergeState } from "../../utils/mergeState";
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
	voormanAlive: boolean;
	now: number;
	sessionOf: CheckQueueProps["sessionOf"];
	onOpenPlan: (planKey: string) => void;
}

/** The Checks tab of the overview: the queue and the open PRs of every plan. */
export function ChecksTab({
	checkQueue,
	voorman,
	planner,
	projectId,
	plans,
	voormanAlive,
	now,
	sessionOf,
	onOpenPlan,
}: ChecksTabProps) {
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
	return (
		<CheckQueue
			pullRequests={pullRequests}
			causes={causes}
			status={checkQueue.status}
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
	);
}
