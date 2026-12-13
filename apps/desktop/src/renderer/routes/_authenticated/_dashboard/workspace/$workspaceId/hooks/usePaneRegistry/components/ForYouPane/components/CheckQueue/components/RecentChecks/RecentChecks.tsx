import { Trans, useLingui } from "@lingui/react/macro";
import {
	formatClockTime,
	formatDateTime,
	formatElapsed,
} from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import type { IconType } from "react-icons";
import { LuBan, LuCheck, LuCircleHelp, LuCircleX } from "react-icons/lu";
import { toneChipClass } from "../../../../../SessionsPane/utils/sessionTone";
import type {
	CheckQueueLink,
	CheckQueueRecent,
} from "../../../../hooks/useCheckQueue";
import { CheckContext, type CheckContextLookup } from "../CheckContext";

interface RecentChecksProps {
	recent: CheckQueueRecent[];
	links: Record<string, CheckQueueLink>;
	now: number;
	onOpenLog: ((logId: string) => void) | null;
	lookup: CheckContextLookup;
}

const OUTCOME_ICON: Record<
	CheckQueueRecent["outcome"],
	{ icon: IconType; className: string }
> = {
	passed: { icon: LuCheck, className: "text-emerald-600" },
	failed: { icon: LuCircleX, className: "text-red-600" },
	cancelled: { icon: LuBan, className: "text-muted-foreground" },
	unknown: { icon: LuCircleHelp, className: "text-muted-foreground" },
};

const OUTCOME_TONE = {
	passed: "ok",
	failed: "bad",
	cancelled: "mute",
	unknown: "mute",
} as const;

/** The last checks a computer finished, newest first, with the log when there is one. */
export function RecentChecks({
	recent,
	links,
	now,
	onOpenLog,
	lookup,
}: RecentChecksProps) {
	const { t } = useLingui();
	if (recent.length === 0) return null;
	const outcomeLabel: Record<CheckQueueRecent["outcome"], string> = {
		passed: t({ message: "passed" }),
		failed: t({ message: "failed" }),
		cancelled: t({ message: "cancelled" }),
		unknown: t({ message: "outcome unknown" }),
	};
	const today = new Date(now).toDateString();
	return (
		<section>
			<h4 className="m-0 border-y border-border bg-muted/40 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
				<Trans>Last finished</Trans>
			</h4>
			<ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
				{recent.map((item) => {
					const started = Date.parse(item.startedAt);
					const link = item.branch ? links[item.branch] : undefined;
					const key = `${item.startedAt}-${item.task}-${item.label}`;
					const { icon: Icon, className } = OUTCOME_ICON[item.outcome];
					const clock = !Number.isFinite(started)
						? null
						: new Date(started).toDateString() === today
							? formatClockTime(started)
							: formatDateTime(started);
					const when = [
						item.minutes === null
							? null
							: formatElapsed(0, Math.round(item.minutes * 60) * 1000),
						clock,
					]
						.filter(Boolean)
						.join(" · ");
					return (
						<li
							key={key}
							className="grid grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5"
						>
							<Icon
								role="img"
								aria-label={outcomeLabel[item.outcome]}
								className={cn("mx-auto size-4", className)}
							/>
							<span className="flex min-w-0 flex-col gap-1">
								<span className="flex min-w-0 flex-wrap items-center gap-x-2">
									<span className="font-semibold">
										{item.label || item.task}
									</span>
									<span className={toneChipClass(OUTCOME_TONE[item.outcome])}>
										{(item.outcome === "passed" ||
											item.outcome === "failed") && (
											<span className="size-1.5 shrink-0 rounded-full bg-current" />
										)}
										{outcomeLabel[item.outcome]}
									</span>
									{when && (
										<span className="text-xs tabular-nums text-muted-foreground">
											{when}
										</span>
									)}
								</span>
								<CheckContext
									branch={item.branch}
									commit={item.commit}
									pr={item.pr}
									link={link}
									workspaceName={link?.workspace?.name ?? null}
									lookup={lookup}
								/>
							</span>
							{item.logId && onOpenLog ? (
								<Button
									variant="ghost"
									size="xs"
									onClick={() => item.logId && onOpenLog(item.logId)}
								>
									<Trans>Log</Trans>
								</Button>
							) : (
								<span />
							)}
						</li>
					);
				})}
			</ul>
		</section>
	);
}
