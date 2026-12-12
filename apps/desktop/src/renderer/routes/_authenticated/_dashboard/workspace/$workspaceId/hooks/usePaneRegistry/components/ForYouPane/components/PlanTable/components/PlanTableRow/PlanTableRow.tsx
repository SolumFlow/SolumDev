import { formatCompactRelativeTime } from "@superset/i18n/format";
import { cn } from "@superset/ui/utils";
import type { PlanCommands } from "../../../../hooks/usePlanCommands";
import { PhaseBar } from "../../../PhaseBar";
import { PlanLocationChip } from "../../../PlanLocationChip";
import { PlanStatusChip } from "../../../PlanStatusChip";
import { NEXT_CELL_CLASS, WIDE_CELL_CLASS } from "../../constants";
import type { PlanTableEntry } from "../../types";
import { PlanCommandsMenu } from "../PlanCommandsMenu";

interface PlanTableRowProps {
	entry: PlanTableEntry;
	nextText: string | null;
	now: number;
	commands: PlanCommands;
	onOpen: () => void;
}

/** One plan: a click on the row opens it; the phase bar and menu stay their own targets. */
export function PlanTableRow({
	entry,
	nextText,
	now,
	commands,
	onOpen,
}: PlanTableRowProps) {
	const { model, status } = entry;
	const workspace =
		status.rows[0]?.name ?? model.plan.workspaces?.[0]?.name ?? null;
	const finished = status.kind === "done";
	return (
		<tr
			className={cn(
				"relative border-border border-b align-middle hover:bg-accent/50 [&>td]:px-1.5 [&>td]:py-2 [&>td:first-child]:pl-3",
				finished && "text-muted-foreground",
			)}
		>
			<td className="max-w-0">
				<button
					type="button"
					onClick={onOpen}
					className="block w-full min-w-0 text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
				>
					<span
						title={model.plan.title}
						className="line-clamp-2 break-words font-medium [overflow-wrap:anywhere]"
					>
						{model.plan.title}
					</span>
					{workspace && (
						<span className="block truncate text-[11px] text-muted-foreground">
							{workspace}
						</span>
					)}
				</button>
				{model.plan.location && model.plan.location.where !== "unknown" && (
					<span className="mt-1 block @[800px]:hidden">
						<PlanLocationChip location={model.plan.location} />
					</span>
				)}
			</td>
			<td className="max-w-0">
				<PlanStatusChip kind={status.kind} />
			</td>
			<td className={cn(WIDE_CELL_CLASS, "whitespace-nowrap")}>
				<PlanLocationChip location={model.plan.location} />
			</td>
			<td className={WIDE_CELL_CLASS}>
				<span className="relative z-10 flex items-center gap-2">
					<PhaseBar phases={model.phases} className="min-w-0 flex-1" />
					<span className="shrink-0 text-xs tabular-nums text-muted-foreground">
						{model.doneCount}/{model.phases.length}
					</span>
				</span>
			</td>
			<td className={cn(NEXT_CELL_CLASS, "max-w-0")}>
				<span
					title={nextText ?? undefined}
					className={cn(
						"line-clamp-2 break-words text-xs [overflow-wrap:anywhere]",
						status.kind === "you"
							? "text-orange-700 dark:text-orange-400"
							: "text-muted-foreground",
					)}
				>
					{nextText ?? "—"}
				</span>
			</td>
			<td
				className={cn(
					WIDE_CELL_CLASS,
					"truncate text-xs text-muted-foreground",
				)}
			>
				{status.updatedAt !== null
					? formatCompactRelativeTime(Math.min(status.updatedAt, now), now)
					: "—"}
			</td>
			<td className={cn(WIDE_CELL_CLASS, "text-right")}>
				<PlanCommandsMenu entry={entry} commands={commands} />
			</td>
		</tr>
	);
}
