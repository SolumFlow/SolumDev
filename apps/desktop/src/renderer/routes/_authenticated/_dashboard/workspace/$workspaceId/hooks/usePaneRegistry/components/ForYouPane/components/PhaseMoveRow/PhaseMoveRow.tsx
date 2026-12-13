import { Trans, useLingui } from "@lingui/react/macro";
import {
	formatClockTime,
	formatCompactRelativeTime,
} from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import {
	LuChevronDown,
	LuChevronRight,
	LuSquareTerminal,
} from "react-icons/lu";
import {
	SessionTabChip,
	type TabLook,
} from "../../../SessionsPane/components/SessionTabChip";
import type { SessionActions } from "../../../SessionsPane/hooks/useSessionActions";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import { toneChipClass } from "../../../SessionsPane/utils/sessionTone";
import { usePhaseStatusText } from "../../hooks/usePhaseStatusText";
import { usePullRequestActions } from "../../providers/PullRequestActionsProvider";
import { PHASE_MOVE_TONE } from "../../utils/phaseMove";
import type { PhaseMoveItem } from "../../utils/phaseMoveItems";
import { MergeControls } from "../PullRequestLine/components/MergeControls";
import { RepairControls } from "../PullRequestLine/components/RepairControls";
import { PhaseMoveDetails } from "./components/PhaseMoveDetails";

/** The element a click on a phase number scrolls to. */
export function phaseRowId(n: number): string {
	return `for-you-phase-${n}`;
}

interface PhaseMoveRowProps {
	item: PhaseMoveItem;
	label: string;
	now: number;
	open: boolean;
	onToggle: () => void;
	actions: SessionActions;
	lookOf: (row: SessionRow) => TabLook | null;
	onShowQueue?: () => void;
	/** The plan of the phase, in a list that holds more than one plan. */
	plan?: { title: string; onOpen: () => void };
}

const liveRow = (row: SessionRow) => !!row.agentTerminalId;

/** One phase: its number and name, what it does now, its sessions and PR, and the buttons that move it. */
export function PhaseMoveRow({
	item,
	label,
	now,
	open,
	onToggle,
	actions,
	lookOf,
	onShowQueue,
	plan,
}: PhaseMoveRowProps) {
	const { t } = useLingui();
	const text = usePhaseStatusText();
	const prActions = usePullRequestActions();
	const { phase, move, rows } = item;
	const { pr, kind } = move;
	const repair = pr && prActions ? prActions.stateOf(pr) : null;
	const merge = pr && prActions ? prActions.mergeOf(pr) : null;
	const working = rows.find((row) => row.agentStatus === "working") ?? null;
	const activityOf = (row: SessionRow | null) =>
		row?.activity && !row.activity.unreadable ? row.activity : null;

	const sub = ((): string | null => {
		const next = text.next(phase.status.next);
		switch (kind) {
			case "you": {
				const signal = phase.status.next.signal;
				if (signal?.kind === "action") return signal.title;
				if (signal?.kind === "questions")
					return t({ message: "The session asks you something" });
				return next;
			}
			case "failed": {
				const failure = pr?.failures[0];
				if (failure) return text.failure(failure);
				return pr ? text.checks[pr.checks] : next;
			}
			case "repairing": {
				const session =
					repair?.repair.kind === "repairing" ? repair.repair.session : null;
				return session?.step ?? null;
			}
			case "working": {
				const activity = activityOf(working);
				if (!activity?.step) return null;
				const at = activity.updatedAt
					? Date.parse(activity.updatedAt)
					: Number.NaN;
				return Number.isNaN(at)
					? activity.step
					: `${activity.step} · ${formatCompactRelativeTime(Math.min(at, now), now)}`;
			}
			case "check-running":
			case "check-queued":
			case "unchecked-pr":
				return pr ? text.checks[pr.checks] : null;
			case "ready-to-merge": {
				const nextAt = merge?.nextRoundAt ?? null;
				return nextAt !== null
					? t({
							message: `all green · the voorman merges it in his round of ± ${formatClockTime(nextAt)}`,
						})
					: t({ message: "all green" });
			}
			case "waits-for-merge": {
				const reason =
					merge?.verdict.kind === "not-yet" ? merge.verdict.firstReason : null;
				return reason ? t({ message: `not yet: ${reason}` }) : next;
			}
			case "in-dev":
				return text.progress["in-dev"];
			default:
				return next;
		}
	})();

	const openRow =
		kind === "repairing" &&
		repair?.repair.kind === "repairing" &&
		repair.repair.session
			? {
					workspaceId: repair.repair.session.workspaceId,
					terminalId: repair.repair.session.terminalId,
				}
			: working
				? {
						workspaceId: working.workspaceId,
						terminalId: working.agentTerminalId,
					}
				: null;
	const number = pr?.number;
	const needs =
		rows
			.filter(liveRow)
			.map((row) => activityOf(row)?.needs)
			.find(Boolean) ?? null;

	return (
		<div
			id={plan ? undefined : phaseRowId(phase.n)}
			tabIndex={-1}
			className="border-b border-border outline-none last:border-b-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
		>
			<div
				className={cn(
					"grid grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-3 px-4 py-3 transition-colors duration-100 hover:bg-accent/40",
					open && "bg-muted/50",
				)}
			>
				<span className="flex size-7 items-center justify-center rounded-lg bg-muted text-xs font-bold tabular-nums text-muted-foreground">
					{phase.n}
				</span>
				<div className="min-w-0">
					<button
						type="button"
						onClick={onToggle}
						className="max-w-full truncate rounded-sm text-left text-[13.5px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					>
						{phase.title}
					</button>
					{plan && (
						<button
							type="button"
							onClick={plan.onOpen}
							className="block max-w-full truncate rounded-sm text-left text-xs text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
						>
							{plan.title}
						</button>
					)}
					<div className="mt-1.5 flex flex-wrap items-center gap-[7px]">
						<span
							className={toneChipClass(
								PHASE_MOVE_TONE[kind],
								cn(
									"h-[22px]",
									(kind === "quiet" || kind === "not-started") &&
										"border-dashed",
								),
							)}
						>
							{kind !== "not-started" && (
								<span className="size-1.5 shrink-0 rounded-full bg-current" />
							)}
							{label}
						</span>
						{rows.filter(liveRow).map((row) => (
							<SessionTabChip
								key={`${row.workspaceId}:${row.agentTerminalId}`}
								name={row.name}
								look={lookOf(row)}
								working={row.agentStatus === "working"}
							/>
						))}
						{pr &&
							(pr.url ? (
								<a
									href={pr.url}
									target="_blank"
									rel="noreferrer"
									className="font-semibold tabular-nums text-sky-700 hover:underline dark:text-sky-400"
								>
									#{number}
								</a>
							) : (
								<span className="font-semibold tabular-nums text-sky-700 dark:text-sky-400">
									#{number}
								</span>
							))}
						{sub && (
							<span className="min-w-0 break-words text-xs text-muted-foreground [overflow-wrap:anywhere]">
								{sub}
							</span>
						)}
					</div>
					{needs && (
						<p className="m-0 mt-1.5 w-fit max-w-full break-words rounded-md border border-orange-500/40 bg-orange-500/10 px-2 py-1 text-xs text-orange-800 [overflow-wrap:anywhere] dark:text-orange-300">
							<Trans>
								<span className="font-semibold">Needs from you:</span> {needs}
							</Trans>
						</p>
					)}
				</div>
				<div className="flex flex-wrap items-center justify-end gap-1.5">
					{pr &&
						prActions &&
						repair &&
						(kind === "failed" || kind === "repaired") && (
							<RepairControls
								pr={pr}
								state={repair}
								actions={prActions}
								now={now}
								show="buttons"
							/>
						)}
					{pr && prActions && merge && kind === "ready-to-merge" && (
						<MergeControls
							pr={pr}
							state={merge}
							actions={prActions}
							now={now}
							show="buttons"
						/>
					)}
					{kind === "check-queued" && onShowQueue && (
						<Button
							size="sm"
							variant="ghost"
							className="h-6 px-2 text-xs text-muted-foreground"
							onClick={onShowQueue}
						>
							{t({ message: "Show the queue" })}
						</Button>
					)}
					{openRow && (
						<Button
							size="sm"
							variant="ghost"
							className="h-6 px-2 text-xs text-muted-foreground"
							onClick={() =>
								actions.openTerminal(openRow.workspaceId, openRow.terminalId)
							}
						>
							<LuSquareTerminal />
							{t({ message: "Open" })}
						</Button>
					)}
					<Button
						size="icon"
						variant="ghost"
						className="size-7 text-muted-foreground"
						aria-expanded={open}
						aria-label={t({ message: `Details of phase ${phase.n}` })}
						onClick={onToggle}
					>
						{open ? <LuChevronDown /> : <LuChevronRight />}
					</Button>
				</div>
			</div>
			{open && (
				<PhaseMoveDetails
					item={item}
					repair={repair}
					merge={merge}
					now={now}
					lookOf={lookOf}
				/>
			)}
		</div>
	);
}
