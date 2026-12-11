import { useSessionQuestions } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { useSessionsOverview } from "../../../SessionsPane/hooks/useSessionsOverview";
import { useForYouData } from "../useForYouData";
import { usePlanMarks } from "../usePlanMarks";

/**
 * Everything the For you tab shows: plans, actions, questions and the
 * sessions of the project. Questions are read once for both halves.
 */
export function useOverviewData(workspaceId: string) {
	const questions = useSessionQuestions();
	const sessions = useSessionsOverview(workspaceId, questions);
	const forYou = useForYouData(workspaceId, questions);
	const marks = usePlanMarks(forYou.projectId);
	return { questions, sessions, forYou, marks };
}

export type OverviewData = ReturnType<typeof useOverviewData>;
