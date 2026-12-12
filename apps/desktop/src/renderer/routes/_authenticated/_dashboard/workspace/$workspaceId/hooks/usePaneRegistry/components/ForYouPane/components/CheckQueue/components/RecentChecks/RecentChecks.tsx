import { Trans, useLingui } from "@lingui/react/macro";
import {
	formatCompactRelativeTime,
	formatElapsed,
} from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import type {
	CheckQueueLink,
	CheckQueueRecent,
} from "../../../../hooks/useCheckQueue";
import { CheckOrigin } from "../CheckOrigin";

interface RecentChecksProps {
	recent: CheckQueueRecent[];
	links: Record<string, CheckQueueLink>;
	now: number;
	onOpenLog: ((logId: string) => void) | null;
}

const OUTCOME_DOT: Record<CheckQueueRecent["outcome"], string> = {
	passed: "bg-emerald-500",
	failed: "bg-red-500",
	cancelled: "bg-muted-foreground/50",
	unknown: "bg-muted-foreground/30",
};

/** The last checks a computer finished, newest first, with the log of a red one. */
export function RecentChecks({
	recent,
	links,
	now,
	onOpenLog,
}: RecentChecksProps) {
	const { t } = useLingui();
	if (recent.length === 0) return null;
	const outcomeLabel: Record<CheckQueueRecent["outcome"], string> = {
		passed: t({ message: "passed" }),
		failed: t({ message: "failed" }),
		cancelled: t({ message: "cancelled" }),
		unknown: t({ message: "outcome unknown" }),
	};
	return (
		<section className="flex flex-col gap-1">
			<h4 className="text-xs font-medium text-muted-foreground">
				<Trans>Recently finished</Trans>
			</h4>
			<ul className="flex flex-col">
				{recent.map((item) => {
					const started = Date.parse(item.startedAt);
					const key = `${item.startedAt}-${item.task}-${item.label}`;
					return (
						<li key={key} className="flex min-w-0 items-center gap-2 py-1">
							<span
								role="img"
								aria-label={outcomeLabel[item.outcome]}
								className={cn(
									"ml-1.5 size-2 shrink-0 rounded-full",
									OUTCOME_DOT[item.outcome],
								)}
							/>
							<span className="shrink-0">{item.label || item.task}</span>
							<CheckOrigin
								branch={item.branch}
								link={item.branch ? links[item.branch] : undefined}
							/>
							<span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
								{item.minutes !== null &&
									formatElapsed(0, Math.round(item.minutes * 60) * 1000)}
								{item.minutes !== null && Number.isFinite(started) && " · "}
								{Number.isFinite(started) &&
									formatCompactRelativeTime(started, now)}
							</span>
							{item.outcome === "failed" && item.logId && onOpenLog ? (
								<Button
									variant="ghost"
									size="sm"
									className="h-6 px-2 text-xs"
									onClick={() => item.logId && onOpenLog(item.logId)}
								>
									<Trans>Log</Trans>
								</Button>
							) : null}
						</li>
					);
				})}
			</ul>
		</section>
	);
}
