import { type ReactNode, useMemo } from "react";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type {
	JustAnsweredSet,
	SessionQuestionSet,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { useForYouFocusStore } from "renderer/routes/_authenticated/_dashboard/stores/forYouFocusStore";
import type { OverviewPaneState, OverviewView } from "../../../../../../types";
import { SessionTabChip } from "../../../SessionsPane/components/SessionTabChip";
import type { SessionActions } from "../../../SessionsPane/hooks/useSessionActions";
import type { SessionStatusState } from "../../../SessionsPane/hooks/useSessionStatus";
import { useTabAppearances } from "../../../SessionsPane/hooks/useTabAppearances";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import type { CheckQueueWarning } from "../../hooks/useCheckQueue";
import type { LiveUpdates } from "../../hooks/useLiveUpdates";
import type { PlanCommands } from "../../hooks/usePlanCommands";
import type {
	PlannerBoardControls,
	PlannerBoardState,
} from "../../hooks/usePlannerBoard";
import { usePlannerOverview } from "../../hooks/usePlannerOverview";
import type { ForYouModel } from "../../utils/buildForYouModel";
import type { RecentChange } from "../../utils/recentChanges";
import { ActionList, type RenderAction } from "../ActionList";
import { ForYouTabs } from "../ForYouTabs";
import { MockUpList, type RenderQuestions } from "../MockUpList";
import { OverviewHeader } from "../OverviewHeader";
import { overviewCounts } from "../OverviewHeader/utils/overviewCounts";
import { PlanList } from "../PlanList";
import { PlannerTab } from "../PlannerTab";
import type { PlanTableEntry } from "../PlanTable";
import { RecentChanges } from "../RecentChanges";
import { SessionTable } from "../SessionTable";
import { VoormanStrip } from "../VoormanStrip";
import { CheckWarnings } from "./components/CheckWarnings";
import { HostSilentBanner } from "./components/HostSilentBanner";

export interface ForYouViewProps {
	projectName: string | null;
	/** The app's own id of the project; the planner knows it under another name. */
	projectId: string | null;
	model: ForYouModel<ForYouAction, SessionQuestionSet>;
	/** What the host answered at least once; until then its list is not empty but unknown. */
	loaded: { mockUps: boolean; actions: boolean };
	planEntries: PlanTableEntry[];
	commands: PlanCommands;
	rows: SessionRow[];
	statusState: SessionStatusState;
	plansState: "loading" | "ready" | "unavailable";
	asOf: { ref: string; fetchedAt: number | null } | null;
	now: number;
	workspaceNames: ReadonlyMap<string, string>;
	view: OverviewView;
	/** The sort and grouping this tab keeps. */
	state: OverviewPaneState;
	onStateChange: (patch: Partial<OverviewPaneState>) => void;
	onOpenPlan: (key: string) => void;
	actions: SessionActions;
	/** One row for an action; `meta` says where it comes from. */
	renderAction: RenderAction;
	renderMockUp: RenderQuestions;
	/** One row for a card from before question windows. */
	renderQuestions: RenderQuestions;
	/** Mock-ups the user answered in the session a moment ago. */
	justAnswered?: ReadonlyArray<JustAnsweredSet>;
	/** The voorman's last round and the next one, from his assessment file. */
	voormanRound?: { at: number | null; nextAt: number | null } | null;
	onWithdraw: (setId: string) => Promise<void>;
	/** Sends answers that did not arrive once more. */
	onRetryAnswers?: (set: SessionQuestionSet, answers: string[]) => void;
	live?: LiveUpdates;
	/** What just happened in the project, newest first. */
	recent?: ReadonlyArray<RecentChange>;
	/** The tab with checks and open PRs; it is always there. */
	checks: { count: number | null; content: ReactNode };
	checkWarnings?: CheckQueueWarning[];
	/** The report tab; absent when no session wrote a report. */
	report?: { unread: boolean; content: ReactNode };
	/** The host's planner board and the choices the user can send it. */
	planner: { board: PlannerBoardState; controls: PlannerBoardControls };
}

const NONE_ANSWERED: ReadonlyArray<JustAnsweredSet> = [];

/** The For you tab: what waits on the user in two lists, then what runs and comes next, plans or sessions. */
export function ForYouView({
	projectName,
	projectId,
	model,
	loaded,
	planEntries,
	commands,
	rows,
	statusState,
	plansState,
	asOf,
	now,
	workspaceNames,
	view,
	state,
	onStateChange,
	onOpenPlan,
	actions,
	renderAction,
	renderMockUp,
	renderQuestions,
	justAnswered = NONE_ANSWERED,
	voormanRound = null,
	onWithdraw,
	onRetryAnswers,
	live,
	recent = [],
	checks,
	checkWarnings = [],
	report,
	planner,
}: ForYouViewProps) {
	const requestRow = useForYouFocusStore((store) => store.focus);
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
	const overview = usePlannerOverview(
		planner.board,
		projectId,
		planEntries,
		plansState === "ready",
	);
	const lists = overview.lists;
	const silentSince = live?.silentSince ?? null;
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
				startable={lists && !lists.hold ? lists.startable : 0}
				live={live}
				now={now}
			/>
			{(silentSince !== null || statusState === "unavailable") && (
				<HostSilentBanner
					silentSince={silentSince}
					onReconnect={live?.reconnect}
				/>
			)}
			{voorman && (
				<VoormanStrip
					row={voorman}
					now={now}
					actions={actions}
					look={tabLook(voorman.workspaceId, voorman.agentTerminalId)}
					round={voormanRound}
				/>
			)}
			<ForYouTabs
				view={view}
				onViewChange={(next) => onStateChange({ view: next })}
				mockUps={{
					count: model.mockUps.length,
					content: (
						<MockUpList
							loaded={loaded.mockUps}
							mockUps={model.mockUps}
							oldQuestions={model.oldQuestions}
							justAnswered={justAnswered}
							workspaceNames={workspaceNames}
							now={now}
							renderMockUp={renderMockUp}
							renderQuestions={renderQuestions}
							renderSessionChip={renderSessionChip}
							onOpenPlan={onOpenPlan}
							onWithdraw={onWithdraw}
							onRetry={onRetryAnswers}
						/>
					),
				}}
				actions={{
					count: model.actions.length,
					content: (
						<ActionList
							loaded={loaded.actions}
							actions={model.actions}
							later={model.laterActions}
							now={now}
							renderAction={renderAction}
							renderSessionChip={renderSessionChip}
							onOpenPlan={onOpenPlan}
						/>
					),
				}}
				planner={{
					trouble: lists
						? lists.hold || lists.condition?.kind === "emergency-stop"
						: planner.board.kind === "error",
					content: (
						<PlannerTab
							board={planner.board}
							overview={overview}
							controls={planner.controls}
							commands={commands}
							actions={actions}
							lookOf={(row) => tabLook(row.workspaceId, row.agentTerminalId)}
							now={now}
							projectId={projectId}
							recent={<RecentChanges changes={recent} />}
							onOpenPlan={onOpenPlan}
							onShowChecks={() => onStateChange({ view: "checks" })}
						/>
					),
				}}
				planCount={planEntries.length}
				sessionCount={rows.length - (voorman ? 1 : 0)}
				plans={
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
						onAnswer={(workspaceId) => {
							requestRow({ kind: "session", workspaceId });
							onStateChange({ view: "mockups" });
						}}
					/>
				}
				checks={{
					count: checks.count,
					trouble: checkWarnings.length > 0,
					content: (
						<div className="flex flex-col gap-3">
							<CheckWarnings warnings={checkWarnings} />
							{checks.content}
						</div>
					),
				}}
				report={report}
			/>
		</div>
	);
}
