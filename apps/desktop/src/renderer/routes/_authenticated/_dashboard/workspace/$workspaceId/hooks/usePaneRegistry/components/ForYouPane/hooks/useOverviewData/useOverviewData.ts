import { useMemo } from "react";
import { useSessionQuestions } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { useSessionsOverview } from "../../../SessionsPane/hooks/useSessionsOverview";
import { useForYouData } from "../useForYouData";
import { useLiveUpdates } from "../useLiveUpdates";
import { usePlanMarks } from "../usePlanMarks";

/**
 * Everything the For you tab shows: plans, actions, questions and the
 * sessions of the project. Questions are read once for both halves.
 */
export function useOverviewData(workspaceId: string) {
	const questions = useSessionQuestions();
	const sessions = useSessionsOverview(workspaceId, questions);
	const working = useMemo(
		() =>
			new Set(
				sessions.rows
					.filter((row) => row.agentStatus === "working")
					.map((row) => row.workspaceId),
			),
		[sessions.rows],
	);
	const forYou = useForYouData(workspaceId, questions, working);
	const marks = usePlanMarks(forYou.projectId);
	const { activeHostUrl } = useLocalHostService();
	const live = useLiveUpdates(activeHostUrl, forYou.projectId);
	return { questions, sessions, forYou, marks, live };
}

export type OverviewData = ReturnType<typeof useOverviewData>;
