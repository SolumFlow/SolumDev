import { Trans } from "@lingui/react/macro";
import type { LiveUpdates } from "../../hooks/useLiveUpdates";
import { LiveLine } from "./components/LiveLine";
import { OverviewSentence } from "./components/OverviewSentence";
import type { OverviewCounts } from "./utils/overviewCounts";

interface OverviewHeaderProps {
	projectName: string | null;
	counts: OverviewCounts;
	/** Phases the planner would start now. */
	startable?: number;
	live?: Pick<LiveUpdates, "connected" | "lastChangeAt" | "silentSince">;
	now?: number;
}

/** The tab's title, what is going on in one sentence, and whether the view is live. */
export function OverviewHeader({
	projectName,
	counts,
	startable,
	live,
	now = Date.now(),
}: OverviewHeaderProps) {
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
				<OverviewSentence counts={counts} startable={startable} />
			</div>
			{live && <LiveLine live={live} now={now} />}
		</header>
	);
}
