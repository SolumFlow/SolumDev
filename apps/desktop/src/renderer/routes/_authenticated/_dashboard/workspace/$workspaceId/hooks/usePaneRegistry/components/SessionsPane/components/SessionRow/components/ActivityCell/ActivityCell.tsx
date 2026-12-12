import { Trans, useLingui } from "@lingui/react/macro";
import { formatRelativeTime } from "@superset/i18n/format";
import { cn } from "@superset/ui/utils";
import type { SessionActivity } from "../../../../utils/deriveSessionRows";

interface ActivityCellProps {
	activity: SessionActivity | null;
	now: number;
}

function PhasePips({ current, total }: { current: number; total: number }) {
	return (
		<span aria-hidden className="inline-flex shrink-0 gap-[3px]">
			{Array.from({ length: Math.min(total, 12) }, (_, index) => index + 1).map(
				(phase) => (
					<i
						key={phase}
						className={cn(
							"h-1 w-3 rounded-sm bg-border",
							phase < current && "bg-primary",
							phase === current && "bg-primary/45",
						)}
					/>
				),
			)}
		</span>
	);
}

export function ActivityCell({ activity, now }: ActivityCellProps) {
	const { t } = useLingui();
	if (!activity) {
		return (
			<span className="text-xs text-muted-foreground/70">
				<Trans>No plan reported</Trans>
			</span>
		);
	}
	if (activity.unreadable) {
		return (
			<span className="text-xs text-muted-foreground">
				<Trans>Status file not readable</Trans>
			</span>
		);
	}
	const { plan, phase, step, staleForMs, updatedAt } = activity;
	const phaseLabel = !phase
		? null
		: phase.total === null
			? t({ message: `phase ${phase.current}` })
			: phase.current > phase.total
				? t({ message: "done" })
				: t({ message: `phase ${phase.current}/${phase.total}` });
	return (
		<span className="flex min-w-0 flex-col gap-1">
			<span className="truncate font-medium">
				{plan ?? (
					<span className="text-muted-foreground/70">
						<Trans>No plan reported</Trans>
					</span>
				)}
			</span>
			{(phase || step) && (
				<span className="flex min-w-0 items-center gap-2">
					{phase && phase.total !== null && (
						<PhasePips current={phase.current} total={phase.total} />
					)}
					<span className="truncate text-xs text-muted-foreground">
						{phaseLabel && (
							<span className="font-semibold tabular-nums text-primary">
								{phaseLabel}
							</span>
						)}
						{phaseLabel && step && " · "}
						{step}
					</span>
				</span>
			)}
			{staleForMs !== null && (
				<span className="text-[11px] text-amber-700 dark:text-amber-400">
					{t({
						message: `reported ${formatRelativeTime(Date.parse(updatedAt), now)}`,
					})}
				</span>
			)}
		</span>
	);
}
