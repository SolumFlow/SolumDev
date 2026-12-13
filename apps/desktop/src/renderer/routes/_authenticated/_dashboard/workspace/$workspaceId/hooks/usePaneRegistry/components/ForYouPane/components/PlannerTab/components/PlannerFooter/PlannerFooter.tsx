import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { useState } from "react";
import type {
	PlannerCommandInput,
	PlannerModeAnswer,
} from "../../../../hooks/usePlannerBoard";
import { usePlannerReasonText } from "../../../../hooks/usePlannerReasonText";
import type { PlannerOverviewLists } from "../../../../utils/plannerOverview";
import { usePlannerModeRefusal } from "../../hooks/usePlannerModeRefusal";
import { ConfirmInRow } from "../ConfirmInRow";

interface PlannerFooterProps {
	lists: PlannerOverviewLists;
	busy: boolean;
	onCommand: (command: PlannerCommandInput) => void;
	onTurnOff: () => Promise<PlannerModeAnswer>;
}

/** The quiet controls under the lists: look again, what the planner could not know, and off. */
export function PlannerFooter({
	lists,
	busy,
	onCommand,
	onTurnOff,
}: PlannerFooterProps) {
	const { t } = useLingui();
	const words = usePlannerReasonText();
	const refusalOf = usePlannerModeRefusal();
	const [answer, setAnswer] = useState<PlannerModeAnswer | null>(null);
	const { data, notes } = lists;
	const pending = data.pendingCommands;
	const refusal = refusalOf(answer);
	return (
		<div className="flex flex-col gap-2 px-1 text-muted-foreground">
			{notes.map((note) => {
				const what = words.problem(note.code);
				const count = note.count;
				return (
					<p key={`${note.projectId}:${note.code}`} className="m-0">
						{count === null
							? t({
									message: `The project could not tell the planner everything: ${what}. Nothing waits for it.`,
								})
							: t({
									message: `The project could not tell the planner everything: ${what} (${count}). Nothing waits for it.`,
								})}
					</p>
				);
			})}
			<div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
				<Button
					size="sm"
					variant="ghost"
					className="h-7 px-2 text-xs text-muted-foreground"
					disabled={busy}
					onClick={() => onCommand({ kind: "reassess" })}
				>
					{t({ message: "Assess again now" })}
				</Button>
				{pending > 0 && (
					<output className="text-xs">
						{t({
							message: plural(pending, {
								one: "# choice of yours waits for the next round",
								other: "# choices of yours wait for the next round",
							}),
						})}
					</output>
				)}
				{!data.simulation && (
					<span className="ml-auto inline-flex flex-wrap items-center gap-2">
						{refusal && (
							<span role="alert" className="text-red-700 dark:text-red-400">
								{refusal}
							</span>
						)}
						<ConfirmInRow
							label={t({ message: "Turn the planner off" })}
							confirmLabel={t({ message: "Turn it off" })}
							onConfirm={async () => {
								setAnswer(null);
								setAnswer(await onTurnOff());
							}}
						/>
					</span>
				)}
			</div>
		</div>
	);
}
