import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { PlanTurn } from "../../utils/sortAndGroupPlans";

export const PLAN_TURN_LABELS: Record<PlanTurn, MessageDescriptor> = {
	you: msg({ message: "Your turn", context: "plan group" }),
	moving: msg({ message: "Moving", context: "plan group" }),
	next: msg({ message: "Next", context: "plan group" }),
	idle: msg({ message: "Idle", context: "plan group" }),
	silent: msg({ message: "Silent for days", context: "plan group" }),
	finished: msg({ message: "Done", context: "plan group" }),
};

/** Groups that start closed: nothing in them needs the eye now. */
export const CLOSED_AT_FIRST: ReadonlySet<PlanTurn> = new Set([
	"silent",
	"finished",
]);
