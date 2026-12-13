import { useLingui } from "@lingui/react/macro";
import { formatRelativeTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import { LuPlay } from "react-icons/lu";
import {
	SessionTabChip,
	type TabLook,
} from "../../../../../SessionsPane/components/SessionTabChip";
import type { PlanCommands } from "../../../../hooks/usePlanCommands";
import { phaseTone } from "../../../../utils/phaseTone";
import {
	availablePlanCommands,
	PLAN_BUTTON_LABELS,
} from "../../../../utils/planCommands";
import { PhaseDots } from "../../../PhaseDots";
import { PlanLocationChip } from "../../../PlanLocationChip";
import { PlanStatusChip } from "../../../PlanStatusChip";
import { StartLoadLine } from "../../../StartLoadLine";
import type { PlanTableEntry } from "../../types";
import { type NowTone, planNowPhase } from "../../utils/planNowPhase";
import { rowCommand } from "../../utils/rowCommand";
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

/** One plan: a click on the row opens it; the chips, the button and the menu stay their own targets. */
export function PlanTableRow({
	entry,
	nextText,
	now,
	commands,
	onOpen,
	tabLook,
}: PlanTableRowProps) {
	const { t, i18n } = useLingui();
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
	const tones = model.phases.map((phase) => phaseTone(phase));
	const red = tones.filter((tone) => tone === "failed").length;
	const yours = tones.filter((tone) => tone === "you").length;
	const progress = [
		t({ message: `${model.doneCount} of ${model.phases.length} done` }),
		red > 0 ? t({ message: `${red} red` }) : null,
		yours > 0 ? t({ message: `${yours} yours` }) : null,
	]
		.filter(Boolean)
		.join(" · ");
	const command = rowCommand(
		availablePlanCommands(status, {
			marked: entry.marked,
			queued: entry.queued ?? false,
		}),
	);
	const lastWord =
		status.updatedAt !== null
			? formatRelativeTime(Math.min(status.updatedAt, now), now)
			: null;
	return (
		<div
			className={cn(
				"group/row relative grid grid-cols-1 items-start gap-x-3.5 gap-y-1.5 border-border border-b py-3 pr-11 pl-4 transition-colors last:border-b-0 hover:bg-accent/50 @[920px]:grid-cols-[minmax(200px,1.5fr)_minmax(140px,1fr)_150px_minmax(230px,1.7fr)] @[920px]:items-center",
				finished && "text-muted-foreground",
			)}
		>
			<div className="min-w-0">
				<button
					type="button"
					onClick={onOpen}
					className="block w-full text-left text-[13.5px] font-semibold after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
				>
					<span
						title={model.plan.title}
						className="line-clamp-2 break-words [overflow-wrap:anywhere]"
					>
						{model.plan.title}
					</span>
				</button>
				{lastWord && (
					<div className="text-xs text-muted-foreground">
						{t({ message: `last word ${lastWord}` })}
					</div>
				)}
			</div>
			<div className="flex min-w-0 flex-row flex-wrap items-center gap-1 @[920px]:flex-col @[920px]:items-start">
				<div className="min-w-0 max-w-full">
					<PlanStatusChip kind={status.kind} />
				</div>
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
					{progress}
				</div>
			</div>
			<div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 text-[12.5px]">
				<div className="min-w-0 flex-1 basis-44">
					{nowPhase && nowLabel && (
						<div
							className={cn(
								nowPhase.tone === "you" &&
									"text-orange-700 dark:text-orange-400",
								nowPhase.tone === "failed" && "text-red-600 dark:text-red-400",
							)}
						>
							{nowLabel[nowPhase.tone]}
						</div>
					)}
					{nextText && (
						<div
							className={cn(
								"break-words [overflow-wrap:anywhere]",
								nowPhase ? "text-muted-foreground" : undefined,
							)}
						>
							{nextText}
						</div>
					)}
					{!nowPhase && !nextText && "—"}
				</div>
				{command && (
					<Tooltip delayDuration={300}>
						<TooltipTrigger asChild>
							<Button
								size="xs"
								variant="outline"
								className="relative z-10"
								disabled={commands.routeFor(command, entry).kind === "none"}
								onClick={() => void commands.press(command, entry)}
							>
								{command !== "clean-up" && <LuPlay />}
								{i18n._(PLAN_BUTTON_LABELS[command])}
							</Button>
						</TooltipTrigger>
						{command !== "clean-up" && (
							<TooltipContent className="max-w-72">
								<StartLoadLine
									load={commands.startLoad}
									className="text-inherit"
								/>
							</TooltipContent>
						)}
					</Tooltip>
				)}
			</div>
			<span className="absolute top-2 right-2 z-10 opacity-0 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100 has-[[data-state=open]]:opacity-100">
				<PlanCommandsMenu entry={entry} commands={commands} onRow={command} />
			</span>
		</div>
	);
}
