import { Trans, useLingui } from "@lingui/react/macro";
import { formatElapsed } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { LuSquareTerminal } from "react-icons/lu";
import type { SessionActions } from "../../hooks/useSessionActions";
import type { SessionRow } from "../../utils/deriveSessionRows";
import { toneChipClass } from "../../utils/sessionTone";

/** The voorman counts as alive while his agent acts or he reported recently. */
export const VOORMAN_QUIET_AFTER_MS = 15 * 60_000;

interface VoormanCardProps {
	row: SessionRow;
	now: number;
	actions: SessionActions;
}

export function isVoormanAlive(row: SessionRow, now: number): boolean {
	if (row.agentStatus === "working" || row.agentStatus === "permission") {
		return true;
	}
	const reportedAt =
		row.activity && !row.activity.unreadable
			? Date.parse(row.activity.updatedAt)
			: Number.NaN;
	return !Number.isNaN(reportedAt) && now - reportedAt < VOORMAN_QUIET_AFTER_MS;
}

export function VoormanCard({ row, now, actions }: VoormanCardProps) {
	const { t } = useLingui();
	const activity =
		row.activity && !row.activity.unreadable ? row.activity : null;
	const alive = isVoormanAlive(row, now);
	return (
		<section
			aria-label={t({ message: "Voorman" })}
			className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[10px] border border-border bg-accent/30 px-3 py-2.5"
		>
			<span className="font-semibold">
				<Trans>Voorman</Trans>
			</span>
			<span className={toneChipClass(alive ? "go" : "mute")}>
				{alive
					? t({ message: "alive" })
					: activity
						? t({
								message: `quiet for ${formatElapsed(Date.parse(activity.updatedAt), now)}`,
							})
						: t({ message: "quiet" })}
			</span>
			{activity?.step && (
				<span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
					{activity.step}
				</span>
			)}
			<Button
				size="xs"
				variant="outline"
				className="ml-auto"
				onClick={() =>
					actions.openTerminal(row.workspaceId, row.agentTerminalId)
				}
			>
				<LuSquareTerminal />
				<Trans>Terminal</Trans>
			</Button>
		</section>
	);
}
