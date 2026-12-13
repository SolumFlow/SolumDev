import { useMemo } from "react";
import type { PlanTableEntry } from "../../components/PlanTable";
import { usePullRequestActions } from "../../providers/PullRequestActionsProvider";
import {
	type PlannerOverview,
	plannerOverviewOf,
} from "../../utils/plannerOverview";
import type { PlannerBoardState } from "../usePlannerBoard";

/** What runs now and what the planner puts next, for the pane's own project. */
export function usePlannerOverview(
	board: PlannerBoardState,
	projectId: string | null,
	entries: readonly PlanTableEntry[],
): PlannerOverview {
	const pullRequests = usePullRequestActions();
	return useMemo(
		() => plannerOverviewOf({ board, projectId, entries, pullRequests }),
		[board, projectId, entries, pullRequests],
	);
}
