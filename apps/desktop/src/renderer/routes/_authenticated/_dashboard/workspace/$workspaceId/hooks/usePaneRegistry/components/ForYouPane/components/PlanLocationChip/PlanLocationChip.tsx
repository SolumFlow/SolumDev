import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { toneChipClass } from "../../../SessionsPane/utils/sessionTone";
import type {
	PlanLocationInput,
	PlanWhere,
} from "../../utils/buildForYouModel";

export const PLAN_WHERE_LABELS: Record<PlanWhere, MessageDescriptor> = {
	branch: msg({
		message: "own branch",
		context: "where the work of a plan is",
	}),
	dev: msg({ message: "dev", context: "where the work of a plan is" }),
	main: msg({ message: "main", context: "where the work of a plan is" }),
	unknown: msg({ message: "unknown", context: "where the work of a plan is" }),
};

const TONE = {
	branch: "info",
	dev: "go",
	main: "ok",
	unknown: "mute",
} as const;

/** Where the plan's work is: its own branch, dev or main. */
export function PlanLocationChip({
	location,
}: {
	location: PlanLocationInput | undefined;
}) {
	const { t, i18n } = useLingui();
	if (!location || location.where === "unknown") {
		return <span className="text-xs text-muted-foreground">—</span>;
	}
	const { where, branch } = location;
	const name = branch ?? "";
	const rule =
		where === "branch"
			? t({ message: `The work is on branch ${name} and not in dev yet.` })
			: where === "dev"
				? branch
					? t({ message: `Branch ${name} is in dev, not in main yet.` })
					: t({ message: "The plan's workspace is in dev, not in main yet." })
				: t({ message: `Branch ${name} is in main.` });
	return (
		<Tooltip delayDuration={300}>
			<TooltipTrigger asChild>
				<span className={toneChipClass(TONE[where], "relative z-10")}>
					{i18n._(PLAN_WHERE_LABELS[where])}
				</span>
			</TooltipTrigger>
			<TooltipContent className="max-w-80 break-words">{rule}</TooltipContent>
		</Tooltip>
	);
}
