import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import type { ModelPlan } from "../../utils/buildForYouModel";
import type { PlanStatus } from "../../utils/planStatus";

export interface PlanTableEntry {
	model: ModelPlan<ForYouAction, SessionQuestionSet>;
	status: PlanStatus;
	/** The user marked it done in the app. */
	marked: boolean;
	/** The user put it in the voorman's queue. */
	queued?: boolean;
}
