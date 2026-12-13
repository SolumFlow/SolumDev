import { Trans, useLingui } from "@lingui/react/macro";
import { formatRelativeTime } from "@superset/i18n/format";
import type { LiveUpdates } from "../../hooks/useLiveUpdates";
import { OverviewSentence } from "./components/OverviewSentence";
import type { OverviewCounts } from "./utils/overviewCounts";

interface OverviewHeaderProps {
	projectName: string | null;
	counts: OverviewCounts;
	live?: LiveUpdates;
	now?: number;
}

/** The tab's title, what is going on in one sentence, and whether the view is live. */
export function OverviewHeader({
	projectName,
	counts,
	live,
	now = Date.now(),
}: OverviewHeaderProps) {
	const { t } = useLingui();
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
				<OverviewSentence counts={counts} />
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
