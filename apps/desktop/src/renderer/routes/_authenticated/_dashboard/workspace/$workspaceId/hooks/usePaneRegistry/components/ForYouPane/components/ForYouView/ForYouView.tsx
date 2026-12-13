import { Trans } from "@lingui/react/macro";
import { type ReactNode, useMemo } from "react";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import type { OverviewPaneState } from "../../../../../../types";
import { SessionTabChip } from "../../../SessionsPane/components/SessionTabChip";
import type { SessionActions } from "../../../SessionsPane/hooks/useSessionActions";
import type { SessionStatusState } from "../../../SessionsPane/hooks/useSessionStatus";
import { useTabAppearances } from "../../../SessionsPane/hooks/useTabAppearances";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import type { CheckQueueWarning } from "../../hooks/useCheckQueue";
import type { LiveUpdates } from "../../hooks/useLiveUpdates";
import type { PlanCommands } from "../../hooks/usePlanCommands";
import type { ForYouModel } from "../../utils/buildForYouModel";
import type { RecentChange } from "../../utils/recentChanges";
import { FirstThis, type WaitingRowControl } from "../FirstThis";
import { ForYouTabs, isOverviewView } from "../ForYouTabs";
import { OverviewHeader } from "../OverviewHeader";
import { overviewCounts } from "../OverviewHeader/utils/overviewCounts";
import { PlanList } from "../PlanList";
import type { PlanTableEntry } from "../PlanTable";
import { RecentChanges } from "../RecentChanges";
import { SessionTable } from "../SessionTable";
import { VoormanStrip } from "../VoormanStrip";

export interface ForYouViewProps {
	projectName: string | null;
	model: ForYouModel<ForYouAction, SessionQuestionSet>;
	planEntries: PlanTableEntry[];
	commands: PlanCommands;
	rows: SessionRow[];
	statusState: SessionStatusState;
	plansState: "loading" | "ready" | "unavailable";
	asOf: { ref: string; fetchedAt: number | null } | null;
	now: number;
	workspaceNames: ReadonlyMap<string, string>;
	/** The view, sort and grouping this tab keeps. */
	state: OverviewPaneState;
	onStateChange: (patch: Partial<OverviewPaneState>) => void;
	defaultView: NonNullable<OverviewPaneState["view"]>;
	onOpenPlan: (key: string) => void;
	actions: SessionActions;
	/** One row for an action; `meta` says where it comes from. */
	renderAction: (
		action: ForYouAction,
		meta: ReactNode,
		row: WaitingRowControl,
	) => ReactNode;
	/** One row for the questions of a session. */
	renderQuestions: (
		set: SessionQuestionSet,
		meta: ReactNode,
		row: WaitingRowControl,
	) => ReactNode;
	/** The voorman's last round and the next one, from his assessment file. */
	voormanRound?: { at: number | null; nextAt: number | null } | null;
	onWithdraw: (setId: string) => Promise<void>;
	/** Sends answers that did not arrive once more. */
	onRetryAnswers?: (set: SessionQuestionSet, answers: string[]) => void;
	live?: LiveUpdates;
	/** What just happened in the project, newest first. */
	recent?: ReadonlyArray<RecentChange>;
	/** The project's check queue tab; absent when the project has none. */
	checks?: { count: number | null; content: ReactNode };
	checkWarnings?: CheckQueueWarning[];
	/** The report tab; absent when no session wrote a report. */
	report?: { unread: boolean; content: ReactNode };
	/** The central planner's board, above the plans. */
	planner?: ReactNode;
}

/** The For you tab: what waits on the user once, then plans or sessions. */
export function ForYouView({
	projectName,
	model,
	planEntries,
	commands,
	rows,
	statusState,
	plansState,
	asOf,
	now,
	workspaceNames,
	state,
	onStateChange,
	defaultView,
	onOpenPlan,
	actions,
	renderAction,
	renderQuestions,
	voormanRound = null,
	onWithdraw,
	onRetryAnswers,
	live,
	recent = [],
	checks,
	checkWarnings,
	report,
	planner,
}: ForYouViewProps) {
	const voorman =
		rows.find(
			(row) =>
				row.activity && !row.activity.unreadable && row.activity.isVoorman,
		) ?? null;
	const tabLook = useTabAppearances();
	const rowById = useMemo(
		() => new Map(rows.map((row) => [row.workspaceId, row])),
		[rows],
	);
	const counts = useMemo(() => overviewCounts(model, rows), [model, rows]);
	const renderSessionChip = (workspaceId: string) => {
		const row = rowById.get(workspaceId);
		const name = row?.name ?? workspaceNames.get(workspaceId);
		if (!name) return null;
		return (
			<SessionTabChip
				name={name}
				look={row ? tabLook(row.workspaceId, row.agentTerminalId) : null}
				working={row?.agentStatus === "working"}
			/>
		);
	};
	return (
		<div className="flex flex-col gap-[18px]">
			<OverviewHeader
				projectName={projectName}
				counts={counts}
				live={live}
				now={now}
			/>
			{statusState === "unavailable" && (
				<output className="block rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
					<Trans>
						The host service does not answer, so plan, checks and worktree are
						missing. Agent status and ports stay live.
					</Trans>
				</output>
			)}
			<FirstThis
				model={model}
				workspaceNames={workspaceNames}
				renderAction={renderAction}
				renderQuestions={renderQuestions}
				renderSessionChip={renderSessionChip}
				onOpenPlan={onOpenPlan}
				onWithdraw={onWithdraw}
				onRetry={onRetryAnswers}
				checkWarnings={checkWarnings}
				onOpenChecks={() => onStateChange({ view: "checks" })}
			/>
			{voorman && (
				<VoormanStrip
					row={voorman}
					now={now}
					actions={actions}
					look={tabLook(voorman.workspaceId, voorman.agentTerminalId)}
					round={voormanRound}
				/>
			)}
			<RecentChanges changes={recent} />
			<ForYouTabs
				view={isOverviewView(state.view) ? state.view : defaultView}
				onViewChange={(view) => onStateChange({ view })}
				planCount={planEntries.length}
				sessionCount={rows.length - (voorman ? 1 : 0)}
				plans={
					<div className="flex flex-col gap-4">
						{planner}
						<PlanList
							entries={planEntries}
							now={now}
							asOf={asOf}
							plansState={plansState}
							sort={state.planSort}
							grouping={state.planGroup ?? "status"}
							onGroupingChange={(planGroup) => onStateChange({ planGroup })}
							commands={commands}
							onOpenPlan={onOpenPlan}
						/>
					</div>
				}
				sessions={
					<SessionTable
						rows={rows}
						projectName={projectName}
						statusState={statusState}
						now={now}
						actions={actions}
						sort={state.sessionSort}
						grouping={state.sessionGroup ?? "none"}
						onGroupingChange={(sessionGroup) => onStateChange({ sessionGroup })}
					/>
				}
				checks={checks}
				report={report}
			/>
		</div>
	);
}
