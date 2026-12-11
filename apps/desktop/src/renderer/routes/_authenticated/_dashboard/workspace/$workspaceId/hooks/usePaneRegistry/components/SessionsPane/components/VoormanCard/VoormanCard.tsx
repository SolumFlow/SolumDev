import { Trans, useLingui } from "@lingui/react/macro";
import { formatElapsed } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { LuPlay, LuSquareTerminal } from "react-icons/lu";
import { OVERVIEW_CARD_CLASS } from "../../../OverviewCard";
import type { SessionActions } from "../../hooks/useSessionActions";
import type { SessionRow } from "../../utils/deriveSessionRows";
import { isVoormanAlive } from "../../utils/isVoormanAlive";
import { toneChipClass } from "../../utils/sessionTone";

interface VoormanCardProps {
	row: SessionRow;
	now: number;
	actions: SessionActions;
}

export function VoormanCard({ row, now, actions }: VoormanCardProps) {
	const { t } = useLingui();
	const activity =
		row.activity && !row.activity.unreadable ? row.activity : null;
	const alive = isVoormanAlive(row, now);
	return (
		<section
			aria-label={t({ message: "Voorman" })}
			className={cn(
				OVERVIEW_CARD_CLASS,
				"flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5",
			)}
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
			{!alive && (
				<Button
					size="xs"
					className="ml-auto"
					onClick={() => void actions.startVoorman(row.workspaceId)}
				>
					<LuPlay />
					<Trans>Start voorman</Trans>
				</Button>
			)}
			<Button
				size="xs"
				variant="outline"
				className={alive ? "ml-auto" : undefined}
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
