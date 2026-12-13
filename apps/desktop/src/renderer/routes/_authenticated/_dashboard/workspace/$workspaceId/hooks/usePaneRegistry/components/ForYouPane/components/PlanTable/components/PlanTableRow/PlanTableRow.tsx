import { useLingui } from "@lingui/react/macro";
import { formatRelativeTime } from "@superset/i18n/format";
import { cn } from "@superset/ui/utils";
import {
	SessionTabChip,
	type TabLook,
} from "../../../../../SessionsPane/components/SessionTabChip";
import type { PlanCommands } from "../../../../hooks/usePlanCommands";
import { PhaseDots } from "../../../PhaseDots";
import { PlanLocationChip } from "../../../PlanLocationChip";
import { PlanStatusChip } from "../../../PlanStatusChip";
import type { PlanTableEntry } from "../../types";
import { type NowTone, planNowPhase } from "../../utils/planNowPhase";
import { PlanCommandsMenu } from "../PlanCommandsMenu";

const MAX_SESSION_CHIPS = 3;

interface PlanTableRowProps {
	entry: PlanTableEntry;
	nextText: string | null;
	now: number;
	commands: PlanCommands;
	onOpen: () => void;
	tabLook: (workspaceId: string, terminalId: string | null) => TabLook | null;
}

/** One plan: a click on the row opens it; the chips and the menu stay their own targets. */
export function PlanTableRow({
	entry,
	nextText,
	now,
	commands,
	onOpen,
	tabLook,
}: PlanTableRowProps) {
	const { t } = useLingui();
	const { model, status } = entry;
	const finished = status.kind === "done";
	const live = status.rows
		.map((row) => ({
			row,
			look: tabLook(row.workspaceId, row.agentTerminalId),
		}))
		.filter(({ look }) => look !== null && !look.closed)
		.slice(0, MAX_SESSION_CHIPS);
	const nowPhase = planNowPhase(model.phases);
	const nowLabel: Record<NowTone, string> | null = nowPhase && {
		you: t({ message: `Phase ${nowPhase.n}: waiting on you` }),
		failed: t({ message: `Phase ${nowPhase.n}: check failed` }),
		working: t({ message: `Phase ${nowPhase.n}: working now` }),
		check: t({ message: `Phase ${nowPhase.n}: check running` }),
		merge: t({ message: `Phase ${nowPhase.n}: waiting for merge` }),
		idle: t({ message: `Phase ${nowPhase.n}: session is idle` }),
	};
	return (
		<div
			className={cn(
				"group/row relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1.5 border-border border-b py-3 pr-11 pl-4 transition-colors last:border-b-0 hover:bg-accent/50 @[920px]:grid-cols-[minmax(190px,1.5fr)_124px_minmax(150px,1fr)_172px_minmax(170px,1.4fr)_92px]",
				finished && "text-muted-foreground",
			)}
		>
			<button
				type="button"
				onClick={onOpen}
				className="min-w-0 text-left text-[13.5px] font-semibold after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
			>
				<span
					title={model.plan.title}
					className="line-clamp-2 break-words [overflow-wrap:anywhere]"
				>
					{model.plan.title}
				</span>
			</button>
			<div className="min-w-0">
				<PlanStatusChip kind={status.kind} />
			</div>
			<div className="col-span-2 flex min-w-0 flex-row flex-wrap items-start gap-1 @[920px]:col-span-1 @[920px]:flex-col">
				{live.length > 0 ? (
					live.map(({ row, look }) => (
						<SessionTabChip
							key={row.workspaceId}
							name={row.name}
							look={look}
							working={row.agentStatus === "working"}
							className="relative z-10"
						/>
					))
				) : (
					<PlanLocationChip location={model.plan.location} />
				)}
			</div>
			<div className="hidden @[920px]:block">
				<PhaseDots phases={model.phases} />
				<div className="mt-[3px] text-xs tabular-nums text-muted-foreground">
					{t({ message: `${model.doneCount} of ${model.phases.length} done` })}
				</div>
			</div>
			<div className="col-span-2 min-w-0 text-[12.5px] @[920px]:col-span-1">
				{nowPhase && nowLabel && (
					<div
						className={cn(
							nowPhase.tone === "you" && "text-orange-700 dark:text-orange-400",
							nowPhase.tone === "failed" && "text-red-600 dark:text-red-400",
						)}
					>
						{nowLabel[nowPhase.tone]}
					</div>
				)}
				{nextText && (
					<div
						title={nextText}
						className={cn(
							"line-clamp-2 break-words [overflow-wrap:anywhere]",
							nowPhase ? "text-muted-foreground" : undefined,
						)}
					>
						{nextText}
					</div>
				)}
				{!nowPhase && !nextText && "—"}
			</div>
			<div className="hidden text-right text-xs text-muted-foreground @[920px]:block">
				{status.updatedAt !== null
					? formatRelativeTime(Math.min(status.updatedAt, now), now)
					: "—"}
			</div>
			<span className="absolute top-2 right-2 z-10 opacity-0 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100 has-[[data-state=open]]:opacity-100">
				<PlanCommandsMenu entry={entry} commands={commands} />
			</span>
		</div>
	);
}
