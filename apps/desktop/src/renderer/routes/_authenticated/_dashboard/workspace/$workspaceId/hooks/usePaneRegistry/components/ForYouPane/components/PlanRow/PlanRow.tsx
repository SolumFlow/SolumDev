import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { formatDate, formatRelativeTime } from "@superset/i18n/format";
import { cn } from "@superset/ui/utils";
import { LuChevronRight } from "react-icons/lu";
import type { ModelPlan } from "../../utils/buildForYouModel";
import { PhaseBar } from "../PhaseBar";

interface PlanRowProps {
	// biome-ignore lint/suspicious/noExplicitAny: the row reads only shared fields
	model: ModelPlan<any, any>;
	now: number;
	onOpen: () => void;
}

/** One plan in the overview: its name, a phase bar and what waits on you. */
export function PlanRow({ model, now, onOpen }: PlanRowProps) {
	const { t } = useLingui();
	const waits = model.waitingCount > 0;
	const due = model.openActions
		.map((action) => action.due as string | null | undefined)
		.filter((value): value is string => !!value)
		.sort()[0];
	return (
		<button
			type="button"
			onClick={onOpen}
			className={cn(
				"grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-border border-b px-1.5 py-2.5 text-left hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring @[640px]:grid-cols-[minmax(0,1fr)_auto_150px_3.5rem_minmax(9rem,auto)_auto]",
				!waits && "text-muted-foreground",
			)}
		>
			<span className="truncate font-medium">{model.plan.title}</span>
			<span className="text-[11px] font-medium text-destructive">
				{due && !Number.isNaN(Date.parse(due))
					? t({
							message: `before ${formatDate(Date.parse(due), { day: "numeric", month: "short" })}`,
						})
					: ""}
			</span>
			<PhaseBar phases={model.phases} className="hidden @[640px]:flex" />
			<span className="hidden text-right text-xs tabular-nums text-muted-foreground @[640px]:block">
				{model.doneCount}/{model.phases.length}
			</span>
			<span
				className={cn(
					"col-span-2 text-xs @[640px]:col-span-1",
					waits
						? "text-amber-700 dark:text-amber-400"
						: "text-muted-foreground",
				)}
			>
				{waits
					? [
							t({
								message: plural(model.waitingCount, {
									one: "# thing for you",
									other: "# things for you",
								}),
							}),
							model.quietSince !== null
								? formatRelativeTime(model.quietSince, now)
								: null,
						]
							.filter(Boolean)
							.join(" · ")
					: t({ message: "Nothing for you" })}
			</span>
			<LuChevronRight className="hidden size-3.5 text-muted-foreground @[640px]:block" />
		</button>
	);
}
