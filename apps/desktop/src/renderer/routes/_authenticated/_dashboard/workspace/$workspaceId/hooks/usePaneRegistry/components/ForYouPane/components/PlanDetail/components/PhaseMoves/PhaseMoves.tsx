import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import type { TabLook } from "../../../../../SessionsPane/components/SessionTabChip";
import type { SessionActions } from "../../../../../SessionsPane/hooks/useSessionActions";
import type { SessionRow } from "../../../../../SessionsPane/utils/deriveSessionRows";
import type { ModelPhase } from "../../../../utils/buildForYouModel";
import type { PhaseMove, PhaseMoveKind } from "../../../../utils/phaseMove";
import { ForYouCard } from "../../../ForYouCard";
import { PhaseMoveRow } from "./components/PhaseMoveRow";

export interface PhaseMoveItem {
	phase: ModelPhase;
	move: PhaseMove;
	/** The sessions on this phase, open or closed. */
	rows: SessionRow[];
}

interface PhaseMovesProps {
	/** Every phase of the plan, in file order. */
	all: PhaseMoveItem[];
	/** The phases that move, most urgent first. */
	moving: PhaseMoveItem[];
	showAll: boolean;
	onShowAllChange: (showAll: boolean) => void;
	openPhase: number | null;
	onOpenPhaseChange: (n: number | null) => void;
	labels: Record<PhaseMoveKind, string>;
	now: number;
	actions: SessionActions;
	lookOf: (row: SessionRow) => TabLook | null;
	onShowQueue?: () => void;
}

/** What moves in the plan now, or every phase; each row opens to its sessions and history. */
export function PhaseMoves({
	all,
	moving,
	showAll,
	onShowAllChange,
	openPhase,
	onOpenPhaseChange,
	labels,
	now,
	actions,
	lookOf,
	onShowQueue,
}: PhaseMovesProps) {
	const { t } = useLingui();
	const shown = showAll ? all : moving;
	const done = all.filter((item) => item.move.kind === "done").length;
	const notStarted = all.filter(
		(item) => item.move.kind === "not-started",
	).length;
	const count = shown.length;
	return (
		<ForYouCard
			title={
				showAll
					? t({ message: `All phases · ${count}` })
					: t({ message: `What moves · ${count}` })
			}
			aside={
				<Button
					size="sm"
					variant="ghost"
					className="h-6 px-2 text-xs text-muted-foreground"
					onClick={() => onShowAllChange(!showAll)}
				>
					{showAll
						? t({ message: "Only what moves" })
						: t({ message: "All phases" })}
				</Button>
			}
		>
			{shown.length === 0 ? (
				<p className="m-0 bg-muted/40 px-4 py-2.5 text-muted-foreground">
					{t({ message: "Nothing moves now." })}
				</p>
			) : (
				<div>
					{shown.map((item, index) => (
						<PhaseMoveRow
							key={`${item.phase.n}:${index}`}
							item={item}
							label={labels[item.move.kind]}
							now={now}
							open={openPhase === item.phase.n}
							onToggle={() =>
								onOpenPhaseChange(
									openPhase === item.phase.n ? null : item.phase.n,
								)
							}
							actions={actions}
							lookOf={lookOf}
							onShowQueue={onShowQueue}
						/>
					))}
				</div>
			)}
			{!showAll && (done > 0 || notStarted > 0) && (
				<div className="flex items-center justify-between rounded-b-xl border-t border-border bg-muted/40 px-4 py-2.5 text-muted-foreground">
					<span>
						{t({ message: `${done} done · ${notStarted} not started` })}
					</span>
					<Button
						size="sm"
						variant="ghost"
						className="h-6 px-2 text-xs text-muted-foreground"
						onClick={() => onShowAllChange(true)}
					>
						{t({ message: "Show them" })}
					</Button>
				</div>
			)}
		</ForYouCard>
	);
}
