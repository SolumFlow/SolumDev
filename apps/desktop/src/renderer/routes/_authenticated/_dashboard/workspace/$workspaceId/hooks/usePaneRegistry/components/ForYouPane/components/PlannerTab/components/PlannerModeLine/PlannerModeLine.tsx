import { useLingui } from "@lingui/react/macro";
import { formatClockTime } from "@superset/i18n/format";
import type { PlannerBoardData } from "../../../../hooks/usePlannerBoard";
import { ToneChip } from "../../../ToneChip";

interface PlannerModeLineProps {
	data: PlannerBoardData;
	/** The coordinator stopped: the order below is from its last round. */
	silent: boolean;
}

/** What the planner does in this mode, in one line, and when it last looked. */
export function PlannerModeLine({ data, silent }: PlannerModeLineProps) {
	const { t } = useLingui();
	const lookedAt = data.rounds.lastOkAt ?? data.rounds.lastAt;
	const at = lookedAt ? formatClockTime(lookedAt) : null;
	return (
		<div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 px-1">
			{silent ? (
				<ToneChip tone="bad">{t({ message: "Planner stands still" })}</ToneChip>
			) : data.simulation ? (
				<ToneChip tone="paused">{t({ message: "Simulation" })}</ToneChip>
			) : (
				<ToneChip tone="paused">{t({ message: "Planner watches" })}</ToneChip>
			)}
			{!silent && (
				<span className="min-w-0 text-muted-foreground">
					{data.simulation
						? t({ message: "Example data: none of this is real work." })
						: t({
								message: "It sets the order and says why, but starts nothing.",
							})}
				</span>
			)}
			<span className="ml-auto text-xs tabular-nums text-muted-foreground">
				{at
					? t({ message: `planner looked at ${at}` })
					: t({ message: "planner has not looked yet" })}
			</span>
		</div>
	);
}
