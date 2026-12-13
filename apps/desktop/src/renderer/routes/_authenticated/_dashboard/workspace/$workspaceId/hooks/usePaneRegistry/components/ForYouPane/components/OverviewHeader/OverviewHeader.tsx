import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatList, formatRelativeTime } from "@superset/i18n/format";
import type { LiveUpdates } from "../../hooks/useLiveUpdates";
import { ToneChip } from "../ToneChip";
import type { OverviewCounts } from "./utils/overviewCounts";

interface OverviewHeaderProps {
	projectName: string | null;
	counts: OverviewCounts;
	live?: LiveUpdates;
	now?: number;
}

/** The tab's title, what is going on in four chips, and whether the view is live. */
export function OverviewHeader({
	projectName,
	counts,
	live,
	now = Date.now(),
}: OverviewHeaderProps) {
	const { t } = useLingui();
	const { waiting, working, running, queued, red } = counts;
	const checkParts = [
		running > 0
			? t({
					message: plural(running, {
						one: "# check running",
						other: "# checks running",
					}),
				})
			: null,
		queued > 0 ? t({ message: `${queued} in the queue` }) : null,
	].filter((part): part is string => part !== null);
	return (
		<header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
			<div className="min-w-0">
				<h1 className="m-0 text-xl font-bold tracking-[-0.015em]">
					<Trans>For you</Trans>
					{projectName && (
						<span className="ml-2 text-xs font-normal tracking-normal text-muted-foreground">
							{projectName}
						</span>
					)}
				</h1>
				<div className="mt-2 flex flex-wrap gap-1.5 empty:hidden">
					{waiting > 0 && (
						<ToneChip tone="you">
							{t({ message: `${waiting} waiting on you` })}
						</ToneChip>
					)}
					{working > 0 && (
						<ToneChip tone="busy">
							{t({
								message: plural(working, {
									one: "# session working",
									other: "# sessions working",
								}),
							})}
						</ToneChip>
					)}
					{checkParts.length > 0 && (
						<ToneChip tone="info">
							{formatList(checkParts, { type: "unit", style: "short" })}
						</ToneChip>
					)}
					{red > 0 && (
						<ToneChip tone="bad">{t({ message: `${red} red` })}</ToneChip>
					)}
				</div>
			</div>
			{live?.connected && (
				<span className="inline-flex items-center gap-[7px] text-xs text-muted-foreground">
					<span
						aria-hidden
						className="size-[7px] rounded-full bg-green-600 ring-[3px] ring-green-600/20"
					/>
					{live.lastChangeAt
						? t({
								message: `live · last report ${formatRelativeTime(Math.min(live.lastChangeAt, now), now)}`,
							})
						: t({ message: "live" })}
				</span>
			)}
		</header>
	);
}
