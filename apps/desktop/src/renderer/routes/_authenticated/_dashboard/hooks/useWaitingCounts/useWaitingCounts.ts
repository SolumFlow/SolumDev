import { useMemo } from "react";
import { isActionReady, useForYouActionList } from "../useForYouActions";
import { isMockUp, useOpenSessionQuestionSets } from "../useSessionQuestions";

/** Mock-ups and actions that wait on the user, per workspace, from the lists the bell keeps fresh. */
export function useWaitingCounts(): ReadonlyMap<string, number> {
	const { sets } = useOpenSessionQuestionSets({ poll: false });
	const { actions } = useForYouActionList({ poll: false });
	return useMemo(() => {
		const counts = new Map<string, number>();
		for (const { workspaceId } of [
			...sets.filter(isMockUp),
			...actions.filter(isActionReady),
		]) {
			counts.set(workspaceId, (counts.get(workspaceId) ?? 0) + 1);
		}
		return counts;
	}, [sets, actions]);
}
