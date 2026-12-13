import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { usePhaseMoveText } from "../../../../hooks/usePhaseMoveText";
import type {
	PlannerBoardData,
	PlannerCommandInput,
} from "../../../../hooks/usePlannerBoard";
import { usePlannerReasonText } from "../../../../hooks/usePlannerReasonText";
import { planFolderOf } from "../../../../utils/plannerLists";
import type { PlannerRow } from "../../../../utils/plannerOverview";
import { PlannerPhaseDetail } from "../PlannerPhaseDetail";
import { PlannerQueueRow } from "../PlannerQueueRow";

interface PlannerPhaseRowProps {
	row: PlannerRow;
	data: PlannerBoardData;
	position?: number;
	/** Under a heading that already says the reason and what the user can do. */
	grouped?: boolean;
	action?: ReactNode;
	open: boolean;
	onToggle: () => void;
	busy: boolean;
	onCommand: (command: PlannerCommandInput) => void;
	onOpenPlan: (planKey: string) => void;
}

/** A row of the planner in the app's own words: the phase title and plan title from the plan list when it has them. */
export function PlannerPhaseRow({
	row,
	data,
	position,
	grouped = false,
	action,
	open,
	onToggle,
	busy,
	onCommand,
	onOpenPlan,
}: PlannerPhaseRowProps) {
	const { t } = useLingui();
	const words = usePlannerReasonText();
	const moves = usePhaseMoveText();
	const { phase, entry, item } = row;
	const why = ((): string => {
		switch (row.seen) {
			case "quiet":
				return t({
					message: "The session is alive, but has said nothing for a while",
				});
			case "no-session":
				return t({
					message: "The project says it runs, but no session works on it",
				});
			case "app":
				return item ? moves[item.move.kind] : words.reason(phase.reason);
			case "planner":
				return words.reason(phase.reason);
		}
	})();
	const n = phase.about?.phaseNumber ?? null;
	const plan =
		entry?.model.plan.title ??
		phase.about?.planTitle ??
		planFolderOf(phase) ??
		phase.planId;
	const title = item?.phase.title ?? plan;
	const where = item
		? t({ message: `phase ${n} · ${plan}` })
		: n === null
			? phase.phaseId
			: t({ message: `phase ${n}` });
	const planKey = entry?.model.plan.key;
	const openPlan = planKey ? () => onOpenPlan(planKey) : undefined;
	return (
		<PlannerQueueRow
			position={position}
			title={title}
			where={where}
			onOpenPlan={openPlan}
			why={grouped ? null : why}
			prioritized={data.controls.priorities.some(
				(priority) => priority.key === phase.key,
			)}
			caution={
				phase.filesUnchecked
					? t({
							message:
								"Files unknown: the planner cannot see whether this collides with work in progress",
						})
					: null
			}
			action={action}
			open={open}
			onToggle={onToggle}
			toggleLabel={t({ message: `Explanation of ${title}, ${where}` })}
		>
			<PlannerPhaseDetail
				phase={phase}
				data={data}
				busy={busy}
				onCommand={onCommand}
				onOpenPlan={openPlan}
			/>
		</PlannerQueueRow>
	);
}
