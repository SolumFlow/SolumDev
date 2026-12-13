import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import {
	type SessionTone,
	toneChipClass,
} from "../../../SessionsPane/utils/sessionTone";
import type { PlanStatusKind } from "../../utils/planStatus";

export const PLAN_STATUS_LABELS: Record<PlanStatusKind, MessageDescriptor> = {
	you: msg({ message: "Waiting on you" }),
	check: msg({ message: "Check" }),
	running: msg({ message: "Running" }),
	paused: msg({ message: "Idle", context: "plan status" }),
	queued: msg({ message: "In the queue", context: "plan status" }),
	stuck: msg({ message: "Silent for days", context: "plan status" }),
	"done-open": msg({ message: "Done, not cleaned up" }),
	later: msg({ message: "Not started" }),
	done: msg({ message: "Done" }),
};

/** The rule behind each status, for its tooltip. */
export const PLAN_STATUS_RULES: Record<PlanStatusKind, MessageDescriptor> = {
	you: msg({
		message:
			"A session asks you something, or an action of this plan waits on you.",
	}),
	check: msg({
		message:
			"A check of this plan runs, or waits in the queue of the check server.",
	}),
	running: msg({ message: "A session works on this plan right now." }),
	paused: msg({
		message:
			"Nobody works on it right now, but the plan or its sessions had word in the last two days.",
	}),
	queued: msg({
		message:
			"You put it in the voorman's queue. He starts it when there is room.",
	}),
	stuck: msg({
		message:
			"Two days without word from a session or the plan files, and nobody works on it now.",
	}),
	"done-open": msg({
		message:
			"Done: plan.md says completed, done or cancelled, every phase is done, or you marked it. A workspace of the plan is still there.",
	}),
	later: msg({ message: "No phase of this plan has started yet." }),
	done: msg({
		message:
			"Done: plan.md says completed, done or cancelled, every phase is done, or you marked it. No workspace is left.",
	}),
};

const TONE: Record<PlanStatusKind, SessionTone> = {
	you: "you",
	check: "info",
	running: "busy",
	paused: "paused",
	queued: "info",
	stuck: "mute",
	"done-open": "ok",
	later: "mute",
	done: "ok",
};

const DASHED = new Set<PlanStatusKind>(["stuck", "done-open"]);

export function PlanStatusChip({ kind }: { kind: PlanStatusKind }) {
	const { i18n } = useLingui();
	return (
		<Tooltip delayDuration={300}>
			<TooltipTrigger asChild>
				<span
					className={toneChipClass(
						TONE[kind],
						cn(
							"relative z-10 min-w-0 overflow-hidden",
							DASHED.has(kind) && "border-dashed",
						),
					)}
				>
					{kind !== "later" && (
						<span
							className={cn(
								"size-1.5 shrink-0 rounded-full bg-current",
								kind === "running" &&
									"animate-pulse motion-reduce:animate-none",
							)}
						/>
					)}
					<span className="truncate">{i18n._(PLAN_STATUS_LABELS[kind])}</span>
				</span>
			</TooltipTrigger>
			<TooltipContent className="flex max-w-72 flex-col gap-0.5">
				<span className="font-medium">{i18n._(PLAN_STATUS_LABELS[kind])}</span>
				<span className="opacity-80">{i18n._(PLAN_STATUS_RULES[kind])}</span>
			</TooltipContent>
		</Tooltip>
	);
}
