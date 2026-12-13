import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import type {
	PlannerBoardData,
	PlannerCommandInput,
} from "../../../../hooks/usePlannerBoard";
import { ConfirmInRow } from "../ConfirmInRow";

interface PlannerControlsProps {
	data: PlannerBoardData;
	busy: boolean;
	onCommand: (command: PlannerCommandInput) => void;
	onEmergencyStop: (on: boolean) => void;
}

/** What steers the whole planner. Reassessing only reruns the decision; it starts no session itself. */
export function PlannerControls({
	data,
	busy,
	onCommand,
	onEmergencyStop,
}: PlannerControlsProps) {
	const paused = data.controls.newStartsPaused;
	const stopped = data.controls.emergencyStop;
	const waiting = data.pendingCommands;
	return (
		<div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-2.5">
			<Button
				size="xs"
				variant="outline"
				disabled={busy}
				onClick={() =>
					onCommand({ kind: paused ? "new-starts-resume" : "new-starts-pause" })
				}
			>
				{paused ? (
					<Trans>Resume new starts</Trans>
				) : (
					<Trans>Pause new starts</Trans>
				)}
			</Button>
			<Button
				size="xs"
				variant="outline"
				disabled={busy}
				onClick={() => onCommand({ kind: "reassess" })}
			>
				<Trans>Reassess now</Trans>
			</Button>
			{waiting > 0 && (
				<span className="text-muted-foreground">
					<Trans>Choices waiting for the next round: {waiting}</Trans>
				</span>
			)}
			<span className="ml-auto">
				{stopped ? (
					<ConfirmInRow
						disabled={busy}
						label={<Trans>Turn emergency stop off</Trans>}
						confirmLabel={<Trans>Yes, hand out work again</Trans>}
						onConfirm={() => onEmergencyStop(false)}
					/>
				) : (
					<ConfirmInRow
						destructive
						disabled={busy}
						label={<Trans>Emergency stop</Trans>}
						confirmLabel={<Trans>Yes, stop handing out work</Trans>}
						onConfirm={() => onEmergencyStop(true)}
					/>
				)}
			</span>
		</div>
	);
}
