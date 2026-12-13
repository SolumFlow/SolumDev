import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatList } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { type ReactNode, useMemo, useState } from "react";
import { LuChevronLeft } from "react-icons/lu";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import {
	SessionTabChip,
	type TabLook,
} from "../../../../../SessionsPane/components/SessionTabChip";
import type { SessionActions } from "../../../../../SessionsPane/hooks/useSessionActions";
import type { SessionRow } from "../../../../../SessionsPane/utils/deriveSessionRows";
import { usePhaseMoveText } from "../../../../hooks/usePhaseMoveText";
import type { PlanCommands } from "../../../../hooks/usePlanCommands";
import type { VoormanBoard } from "../../../../hooks/useVoormanBoard";
import { usePullRequestActions } from "../../../../providers/PullRequestActionsProvider";
import {
	movingPhases,
	PHASE_MOVE_TONE,
	phaseMove,
} from "../../../../utils/phaseMove";
import { planMessageSuggestions } from "../../../../utils/planMessage";
import { ForYouCard } from "../../../ForYouCard";
import { PlanLocationChip } from "../../../PlanLocationChip";
import { PlanStatusChip } from "../../../PlanStatusChip";
import type { PlanTableEntry } from "../../../PlanTable";
import { PullRequestLine } from "../../../PullRequestLine";
import { PhaseMap } from "../PhaseMap";
import { type PhaseMoveItem, PhaseMoves } from "../PhaseMoves";
import { phaseRowId } from "../PhaseMoves/components/PhaseMoveRow";
import { PlanMessageBox } from "../PlanMessageBox";
import { PlanStatusBar } from "../PlanStatusBar";
import { VoormanVerdict } from "../VoormanVerdict";

interface PlanDetailBodyProps {
	entry: PlanTableEntry;
	commands: PlanCommands;
	actions: SessionActions;
	now: number;
	onBack: () => void;
	onShowQueue?: () => void;
	renderAction: (action: ForYouAction) => ReactNode;
	renderQuestions: (set: SessionQuestionSet) => ReactNode;
	voorman?: VoormanBoard;
	tabLook: (workspaceId: string, terminalId: string | null) => TabLook | null;
}

/** One plan as the voorman and its sessions see it: phases, what moves, what waits on you. */
export function PlanDetailBody({
	entry,
	commands,
	actions,
	now,
	onBack,
	onShowQueue,
	renderAction,
	renderQuestions,
	voorman,
	tabLook,
}: PlanDetailBodyProps) {
	const { t, i18n } = useLingui();
	const labels = usePhaseMoveText();
	const prActions = usePullRequestActions();
	const { model, status } = entry;
	const targets = commands.targetsFor(entry);
	const [showAll, setShowAll] = useState(false);
	const [openPhase, setOpenPhase] = useState<number | null>(null);
	const lookOf = (row: SessionRow) =>
		tabLook(row.workspaceId, row.agentTerminalId);

	const items = useMemo<PhaseMoveItem[]>(() => {
		const rowsOfPhase = (n: number) => {
			const workspaceId = model.plan.phases.find((phase) => phase.n === n)
				?.session?.workspaceId;
			return status.rows.filter((row) => {
				if (row.workspaceId === workspaceId) return true;
				const activity =
					row.activity && !row.activity.unreadable ? row.activity : null;
				return activity?.phase?.current === n;
			});
		};
		return model.phases.map((phase) => {
			const rows = phase.status.progress === "done" ? [] : rowsOfPhase(phase.n);
			return {
				phase,
				rows,
				move: phaseMove({
					phase,
					working: rows.some((row) => row.agentStatus === "working"),
					hasSession: rows.some((row) => !!row.agentTerminalId),
					repairOf: (pr) => prActions?.stateOf(pr) ?? null,
					mergeOf: (pr) => prActions?.mergeOf(pr) ?? null,
				}),
			};
		});
	}, [model, status.rows, prActions]);
	const moving = movingPhases(items);

	const total = model.phases.length;
	const done = model.doneCount;
	const openPrs = model.pullRequests.filter(
		(pr) => pr.stage !== "merged" && pr.stage !== "closed",
	).length;
	const phaseNumbers = new Set(model.phases.map((phase) => phase.n));
	const looseOpenPrs = model.pullRequests.filter(
		(pr) =>
			pr.stage !== "merged" &&
			pr.stage !== "closed" &&
			!pr.phases.some((n) => phaseNumbers.has(n)),
	);
	const waiting = model.waitingCount;
	const open = model.openActions.length + model.questionSets.length;
	const liveRows = status.rows.filter((row) => !!row.agentTerminalId);

	const selectPhase = (n: number) => {
		setOpenPhase(n);
		if (!moving.some((item) => item.phase.n === n)) setShowAll(true);
		requestAnimationFrame(() => {
			const target = document.getElementById(phaseRowId(n));
			target?.scrollIntoView({ block: "nearest", behavior: "smooth" });
			target?.focus({ preventScroll: true });
		});
	};

	return (
		<div className="flex flex-col gap-[18px]">
			<div>
				<Button
					size="sm"
					variant="ghost"
					className="text-muted-foreground"
					onClick={onBack}
				>
					<LuChevronLeft />
					<Trans>All plans</Trans>
				</Button>
			</div>
			<header className="flex flex-wrap items-start justify-between gap-4">
				<div className="min-w-0">
					<h1 className="m-0 text-xl font-bold tracking-[-0.015em]">
						{model.plan.title}
					</h1>
					<div className="mt-2 flex flex-wrap items-center gap-2">
						<PlanStatusChip kind={status.kind} />
						{model.plan.location && model.plan.location.where !== "unknown" && (
							<PlanLocationChip location={model.plan.location} />
						)}
						<span className="text-muted-foreground">
							{total > 0 && t({ message: `${done} of ${total} done` })}
							{total > 0 && " · "}
							{t({
								message: plural(openPrs, {
									one: "# open PR",
									other: "# open PRs",
								}),
							})}
						</span>
					</div>
				</div>
				{liveRows.length > 0 && (
					<div className="flex flex-wrap justify-end gap-1.5">
						{liveRows.map((row) => (
							<SessionTabChip
								key={`${row.workspaceId}:${row.agentTerminalId}`}
								name={row.name}
								look={lookOf(row)}
								working={row.agentStatus === "working"}
							/>
						))}
					</div>
				)}
			</header>

			{total > 0 && (
				<PhaseMap
					phases={items.map((item) => ({
						n: item.phase.n,
						title: item.phase.title,
						label: labels[item.move.kind],
						tone:
							item.move.kind === "not-started" || item.move.kind === "quiet"
								? "mute"
								: PHASE_MOVE_TONE[item.move.kind],
					}))}
					selected={openPhase}
					onSelect={selectPhase}
				/>
			)}

			{voorman?.data && (
				<VoormanVerdict
					board={voorman.data}
					planKey={model.plan.key}
					planTitle={model.plan.title}
					now={now}
					voormanLook={
						targets.voorman
							? tabLook(targets.voorman.workspaceId, targets.voorman.terminalId)
							: null
					}
					onReassess={() =>
						voorman.request("reassess", { plan: model.plan.key })
					}
				/>
			)}
			<PlanStatusBar entry={entry} commands={commands} now={now} />

			{(open > 0 || model.closedActions.length > 0) && (
				<ForYouCard
					tone="you"
					lead="you"
					title={t({ message: `Waiting on you · ${waiting}` })}
				>
					<div className="flex flex-col">
						{waiting === 0 && (
							<p className="m-0 border-border border-b px-4 py-3 text-muted-foreground last:border-b-0">
								<Trans>Nothing waits on you in this plan.</Trans>
							</p>
						)}
						{model.questionSets.map((set) => (
							<div key={set.id}>{renderQuestions(set)}</div>
						))}
						{[...model.openActions]
							.sort((a, b) => Number(b.ready) - Number(a.ready))
							.map((action) => (
								<div key={action.id}>{renderAction(action)}</div>
							))}
					</div>
					{model.closedActions.length > 0 && (
						<details className="border-t border-border px-4 py-2.5 text-xs">
							<summary className="cursor-pointer select-none text-muted-foreground">
								{t({
									message: plural(model.closedActions.length, {
										one: "# done",
										other: "# done",
									}),
								})}
							</summary>
							<div className="mt-2 flex flex-col gap-2 opacity-80">
								{model.closedActions.map((action) => (
									<div key={action.id}>{renderAction(action)}</div>
								))}
							</div>
						</details>
					)}
				</ForYouCard>
			)}

			{total === 0 ? (
				<p className="m-0 text-xs text-muted-foreground">
					<Trans>This plan has no phase files.</Trans>
				</p>
			) : (
				<PhaseMoves
					all={items}
					moving={moving}
					showAll={showAll}
					onShowAllChange={setShowAll}
					openPhase={openPhase}
					onOpenPhaseChange={setOpenPhase}
					labels={labels}
					now={now}
					actions={actions}
					lookOf={lookOf}
					onShowQueue={onShowQueue}
				/>
			)}

			{looseOpenPrs.length > 0 && (
				<ForYouCard title={t({ message: "Pull requests without a phase" })}>
					<div className="flex flex-col gap-2 px-4 py-3 text-xs">
						{looseOpenPrs.map((pr) => (
							<PullRequestLine
								key={`${pr.repo}#${pr.number}`}
								pr={pr}
								now={now}
								showPhases
							/>
						))}
					</div>
				</ForYouCard>
			)}

			{status.kind !== "done" && (
				<PlanMessageBox
					suggestions={planMessageSuggestions(model, status).map((item) =>
						i18n._(item),
					)}
					voorman={targets.voorman}
					sessions={targets.recipients.sessions}
					defaultTerminalId={targets.recipients.defaultTerminalId}
					lookOf={(recipient) =>
						tabLook(recipient.workspaceId, recipient.terminalId)
					}
					onSend={(text, recipient, requestId) =>
						commands.sendText(text, entry, recipient, requestId)
					}
				/>
			)}

			{(model.plan.suggestedSessions ?? []).length > 0 && (
				<p className="m-0 text-[11.5px] text-muted-foreground">
					{t({
						message: `Maybe also on this plan: ${formatList(
							(model.plan.suggestedSessions ?? []).map((item) => item.name),
						)}. Its status file names no known plan, so it gets nothing from here until it names this one.`,
					})}
				</p>
			)}
		</div>
	);
}
