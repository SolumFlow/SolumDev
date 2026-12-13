import { useLingui } from "@lingui/react/macro";
import { formatClockTime, formatRelativeTime } from "@superset/i18n/format";
import { cn } from "@superset/ui/utils";
import type { LiveUpdates } from "../../../../hooks/useLiveUpdates";

interface LiveLineProps {
	live: Pick<LiveUpdates, "connected" | "lastChangeAt" | "silentSince">;
	now: number;
}

/** Whether the view follows the host as it happens, or since when it does not. */
export function LiveLine({ live, now }: LiveLineProps) {
	const { t } = useLingui();
	const silent = live.silentSince !== null;
	if (!silent && !live.connected) return null;
	const since = live.silentSince ? formatClockTime(live.silentSince) : "";
	const ago = live.lastChangeAt
		? formatRelativeTime(Math.min(live.lastChangeAt, now), now)
		: null;
	return (
		<span
			className={cn(
				"inline-flex items-center gap-[7px] text-xs",
				silent ? "text-red-600 dark:text-red-400" : "text-muted-foreground",
			)}
		>
			<span
				aria-hidden
				className={cn(
					"size-[7px] rounded-full",
					silent ? "bg-red-600" : "bg-green-600 ring-[3px] ring-green-600/20",
				)}
			/>
			{silent
				? t({ message: `no connection since ${since}` })
				: ago
					? t({ message: `live · last change ${ago}` })
					: t({ message: "live" })}
		</span>
	);
}
