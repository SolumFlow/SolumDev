import { type ReactNode, useCallback, useMemo } from "react";
import { electronTrpc } from "renderer/lib/electron-trpc";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import {
	isMockUp,
	type SessionQuestionSet,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { useQuestionAnswersStore } from "renderer/routes/_authenticated/_dashboard/stores/questionAnswersStore";
import type { OverviewPaneState, OverviewView } from "../../../../types";
import { useLiveAgents } from "../SessionsPane/hooks/useLiveAgents";
import { useSessionActions } from "../SessionsPane/hooks/useSessionActions";
import { ChecksTab } from "./components/ChecksTab";
import {
	type ActionMutations,
	ForYouActionCard,
} from "./components/ForYouActionCard";
import { isOverviewView } from "./components/ForYouTabs";
import { ForYouView } from "./components/ForYouView";
import { MockUpRow } from "./components/MockUpRow";
import { MorningReport } from "./components/MorningReport";
import { PlanDetail } from "./components/PlanDetail";
import type { PlanTableEntry } from "./components/PlanTable";
import { QuestionRow } from "./components/QuestionRow";
import { SelectableText } from "./components/SelectableText";
import { WaitingMeta } from "./components/WaitingMeta";
import type { WaitingRowControl } from "./components/WaitingRow";
import { useCheckQueue } from "./hooks/useCheckQueue";
import { useOverviewData } from "./hooks/useOverviewData";
import { usePlanCommands } from "./hooks/usePlanCommands";
import { usePlannerBoard } from "./hooks/usePlannerBoard";
import { useRecentChanges } from "./hooks/useRecentChanges";
import { useSessionReports } from "./hooks/useSessionReports";
import { useStartView } from "./hooks/useStartView";
import { useVoormanBoard } from "./hooks/useVoormanBoard";
import { OverviewPullRequestActions } from "./providers/OverviewPullRequestActions";
import { chooseRunWorkspace } from "./utils/chooseRunWorkspace";
import { mergeState } from "./utils/mergeState";
import { planStatus } from "./utils/planStatus";
import type { QuestionLink } from "./utils/questionLinks";
import { snapshotOf } from "./utils/recentChanges";
import { repairSessionsOf, repairState } from "./utils/repairState";

interface ForYouPaneProps {
	workspaceId: string;
	state: OverviewPaneState;
	/** Where a pane that never chose a view starts when nothing waits on the user. */
	defaultView: OverviewView;
	onStateChange: (state: OverviewPaneState) => void;
	/** Opens a page in a tab of this workspace. */
	onOpenPage: (slug: string) => void;
}

/** What waits on the user in this project, its plans and its sessions. */
export function ForYouPane({
	workspaceId,
	state,
	defaultView,
	onStateChange,
	onOpenPage,
}: ForYouPaneProps) {
	const { mutate: openUrl } = electronTrpc.external.openUrl.useMutation();
	const { questions, sessions, forYou, marks, live } =
		useOverviewData(workspaceId);
	const { model } = forYou;
	const voorman = useVoormanBoard(forYou.projectId);
	const planner = usePlannerBoard();
	const { rows, now } = sessions;
	const actions = useSessionActions();
	const agents = useLiveAgents();
	const commands = usePlanCommands({
		rows,
		agents,
		now: sessions.now,
		projectId: forYou.projectId,
		sendMessage: actions.sendMessage,
		marks,
	});
	const redToRepair = useMemo(() => {
		const sessionsOfRows = repairSessionsOf(rows);
		const seen = new Set<string>();
		return model.plans.flatMap((plan) =>
			plan.pullRequests.filter((pr) => {
				const key = `${pr.repo ?? ""}#${pr.number}`;
				if (seen.has(key)) return false;
				seen.add(key);
				return (
					repairState({
						pr,
						sessions: sessionsOfRows,
						requests: voorman.data?.requests ?? [],
						retests: [],
						voormanAlive: commands.voormanAlive,
						canRetestLocally: false,
					})?.repair.kind === "offer"
				);
			}),
		);
	}, [model.plans, rows, voorman.data, commands.voormanAlive]);
	const greenToMerge = useMemo(() => {
		const seen = new Set<string>();
		return model.plans.flatMap((plan) =>
			plan.pullRequests.filter((pr) => {
				const key = `${pr.repo ?? ""}#${pr.number}`;
				if (seen.has(key)) return false;
				seen.add(key);
				return !!mergeState({
					pr,
					round: voorman.data?.assessment ?? null,
					requests: voorman.data?.requests ?? [],
					voormanAlive: commands.voormanAlive,
					now,
				})?.canMerge;
			}),
		);
	}, [model.plans, voorman.data, commands.voormanAlive, now]);
	const planEntries = useMemo<PlanTableEntry[]>(
		() =>
			model.plans.map((plan) => {
				const marked = marks.marked.has(plan.plan.key);
				const queued = marks.queued.has(plan.plan.key);
				return {
					model: plan,
					marked,
					queued,
					status: planStatus(plan, rows, marked, sessions.now, queued),
				};
			}),
		[model.plans, rows, marks.marked, marks.queued, sessions.now],
	);
	const snapshot = useMemo(
		() => snapshotOf(rows, model.plans),
		[rows, model.plans],
	);
	const recent = useRecentChanges(
		snapshot,
		sessions.statusState === "ready" && forYou.plansState === "ready",
	);
	const plan = state.plan;
	const findSelected = (entries: PlanTableEntry[]) =>
		plan
			? (entries.find((entry) => entry.model.plan.key === plan) ??
				entries.find((entry) => entry.model.plan.title === plan))
			: undefined;
	const rowById = useMemo(
		() => new Map(rows.map((row) => [row.workspaceId, row])),
		[rows],
	);
	const projectNames = useMemo(
		() => new Map(rows.map((row) => [row.workspaceId, row.name])),
		[rows],
	);

	const { client, refresh } = forYou.actions;
	const mutations = useMemo<ActionMutations | null>(
		() =>
			client
				? {
						ready: (id) => client.ready.mutate({ id }),
						complete: (input) => client.complete.mutate(input),
						cancel: (input) => client.cancel.mutate(input),
						storeSecret: (input) => client.storeSecret.mutate(input),
						refresh: () => void refresh(),
					}
				: null,
		[client, refresh],
	);
	const renderActionRow = useCallback(
		(action: ForYouAction, meta: ReactNode, row?: WaitingRowControl) =>
			mutations ? (
				<ForYouActionCard
					action={action}
					now={now}
					runWorkspace={chooseRunWorkspace(action, forYou.workspaces)}
					mutations={mutations}
					meta={meta}
					chip={row?.chip}
					open={row?.open ?? true}
					onToggle={row?.onToggle}
					onOpenSession={
						action.sessionActive
							? () =>
									actions.openTerminal(action.workspaceId, action.terminalId)
							: undefined
					}
				/>
			) : null,
		[now, mutations, forYou.workspaces, actions],
	);
	const sessionNameOf = useCallback(
		(workspaceId: string) =>
			rowById.get(workspaceId)?.name ??
			forYou.workspaceNames.get(workspaceId) ??
			workspaceId,
		[rowById, forYou.workspaceNames],
	);
	const openLink = useCallback(
		({ slug, url }: QuestionLink) => (slug ? onOpenPage(slug) : openUrl(url)),
		[onOpenPage, openUrl],
	);
	const sentAnswers = useQuestionAnswersStore((store) => store.bySetId);
	const dropAnswer = useQuestionAnswersStore((store) => store.dismiss);
	const renderMockUpRow = useCallback(
		(set: SessionQuestionSet, meta: ReactNode, row?: WaitingRowControl) => (
			<MockUpRow
				set={set}
				sessionName={sessionNameOf(set.workspaceId)}
				now={now}
				undelivered={sentAnswers[set.id]}
				meta={meta}
				chip={row?.chip}
				open={row?.open ?? true}
				onToggle={row?.onToggle}
				onSend={(answers) => questions.answer(set, answers)}
				onChooseAgain={() => dropAnswer(set.id)}
				onOpenLink={openLink}
				onOpenSession={() =>
					actions.openTerminal(set.workspaceId, set.terminalId)
				}
				onWithdraw={() => questions.withdraw(set.id)}
				onSaveDraft={(answers) => questions.saveDraft(set.id, answers)}
			/>
		),
		[now, sentAnswers, dropAnswer, questions, sessionNameOf, openLink, actions],
	);
	const renderQuestionRow = useCallback(
		(set: SessionQuestionSet, meta: ReactNode, row?: WaitingRowControl) => (
			<QuestionRow
				set={set}
				sessionName={sessionNameOf(set.workspaceId)}
				failed={rowById.get(set.workspaceId)?.waitingOn.kind === "failed"}
				meta={meta}
				chip={row?.chip}
				open={row?.open ?? true}
				onToggle={row?.onToggle}
				onSend={(answers) => questions.answer(set, answers)}
				onOpenLink={openLink}
				onDismiss={() => questions.withdraw(set.id)}
				onSaveDraft={(answers) => questions.saveDraft(set.id, answers)}
			/>
		),
		[questions, rowById, sessionNameOf, openLink],
	);
	const renderPlanAction = useCallback(
		(action: ForYouAction) =>
			action.status === "open"
				? renderActionRow(
						action,
						<WaitingMeta
							chip={null}
							planTitle={null}
							phase={action.reported?.phase ?? action.blocksPhases?.[0] ?? null}
							at={action.createdAt}
							now={now}
						/>,
					)
				: mutations && (
						<ForYouActionCard
							action={action}
							now={now}
							runWorkspace={chooseRunWorkspace(action, forYou.workspaces)}
							mutations={mutations}
						/>
					),
		[renderActionRow, now, mutations, forYou.workspaces],
	);
	const renderPlanQuestions = useCallback(
		(set: SessionQuestionSet) =>
			(isMockUp(set) ? renderMockUpRow : renderQuestionRow)(
				set,
				<WaitingMeta
					chip={null}
					planTitle={null}
					phase={set.reported?.phase ?? null}
					at={set.askedAt}
					now={now}
				/>,
			),
		[renderMockUpRow, renderQuestionRow, now],
	);
	const assessment = voorman.data?.assessment ?? null;
	const voormanRound = useMemo(() => {
		if (!assessment) return null;
		const at = Date.parse(assessment.roundAt);
		const nextAt = assessment.nextRoundAt
			? Date.parse(assessment.nextRoundAt)
			: Number.NaN;
		return {
			at: Number.isNaN(at) ? null : at,
			nextAt: Number.isNaN(nextAt) ? null : nextAt,
		};
	}, [assessment]);
	const selected = findSelected(planEntries);
	const startView = useStartView({
		ready:
			forYou.projectId !== null && questions.loaded && forYou.actions.loaded,
		mockUps: model.mockUps.length,
		actions: model.actions.length,
		fallback: defaultView,
	});
	const view = isOverviewView(state.view) ? state.view : startView;
	const showingChecks = !selected && view === "checks";
	const checkQueue = useCheckQueue(
		forYou.projectId,
		workspaceId,
		showingChecks,
		!!selected,
	);
	const liveCount = checkQueue.reading?.snapshot?.computers.reduce(
		(sum, computer) =>
			sum +
			computer.lanes.reduce(
				(inLane, lane) => inLane + lane.waiting.length + (lane.running ? 1 : 0),
				0,
			),
		0,
	);
	const sessionOf = useCallback(
		(workspaceId: string) => {
			const row = rowById.get(workspaceId);
			if (!row) return null;
			const activity =
				row.activity && !row.activity.unreadable ? row.activity : null;
			return {
				terminalId: row.agentSessions[0]?.terminalId ?? row.agentTerminalId,
				plan: activity?.plan ?? null,
				phase: activity?.phase ?? null,
			};
		},
		[rowById],
	);
	const pullRequestKey = (pr: { repo: string | null; number: number }) =>
		`${pr.repo ?? ""}#${pr.number}`;
	const reportPullRequests = (() => {
		const green = new Set(greenToMerge.map(pullRequestKey));
		const red = new Map(redToRepair.map((pr) => [pullRequestKey(pr), pr]));
		const seen = new Set<string>();
		return model.plans.flatMap((entry) =>
			entry.pullRequests.flatMap((pr) => {
				const key = pullRequestKey(pr);
				if (seen.has(key)) return [];
				seen.add(key);
				const toRepair = red.get(key);
				return {
					pr,
					planTitle: entry.plan.title,
					canMerge: green.has(key),
					onRepair: toRepair
						? () =>
								void voorman.request("repair", {
									pr: toRepair.number,
									...(toRepair.repo ? { repo: toRepair.repo } : {}),
									...(toRepair.head ? { head: toRepair.head } : {}),
								})
						: undefined,
				};
			}),
		);
	})();
	const sessionReports = useSessionReports(forYou.projectId);
	const latestReport = sessionReports.reports[0];
	const report = latestReport
		? {
				unread: latestReport.readAt === null,
				content: (
					<MorningReport
						reports={sessionReports.reports}
						waitingCount={model.waitingCount}
						pullRequests={reportPullRequests}
						toMerge={{
							numbers: greenToMerge.map((pr) => pr.number),
							onMerge: async (confirmed) => {
								const [first, ...rest] = confirmed.flatMap(
									(number) =>
										greenToMerge.find((pr) => pr.number === number) ?? [],
								);
								if (!first) return;
								const target = (pr: typeof first) => ({
									pr: pr.number,
									...(pr.repo ? { repo: pr.repo } : {}),
									...(pr.head ? { head: pr.head } : {}),
								});
								await voorman.request("merge", target(first), rest.map(target));
							},
						}}
						nextRoundAt={voormanRound?.nextAt ?? null}
						onShowChecks={() => onStateChange({ ...state, view: "checks" })}
						onOpenPlan={(key) => openPlan(key)}
						onShowWaiting={() =>
							onStateChange({
								...state,
								view: model.mockUps.length > 0 ? "mockups" : "actions",
							})
						}
						onMarkRead={sessionReports.markRead}
						onReply={sessionReports.reply}
					/>
				),
			}
		: undefined;
	const checks = {
		count: showingChecks
			? (liveCount ?? checkQueue.count)
			: (checkQueue.count ?? liveCount ?? null),
		content: (
			<ChecksTab
				checkQueue={checkQueue}
				voorman={voorman}
				planner={planner.state}
				projectId={forYou.projectId}
				plans={model.plans}
				voormanAlive={commands.voormanAlive}
				now={now}
				sessionOf={sessionOf}
				onOpenPlan={(key) => openPlan(key)}
			/>
		),
	};
	const openPlan = (key: string | undefined) => {
		const { plan: _closed, ...rest } = state;
		onStateChange(key ? { ...rest, plan: key } : rest);
	};

	return (
		<SelectableText className="@container h-full min-w-0 flex-1 overflow-y-auto">
			<div className="mx-auto flex max-w-[1180px] flex-col gap-6 p-5 text-[13px]">
				{selected ? (
					<PlanDetail
						key={selected.model.plan.key}
						entry={selected}
						commands={commands}
						actions={actions}
						now={now}
						onBack={() => openPlan(undefined)}
						onShowQueue={() => {
							const { plan: _closed, ...rest } = state;
							onStateChange({ ...rest, view: "checks" });
						}}
						renderAction={renderPlanAction}
						renderQuestions={renderPlanQuestions}
						voorman={voorman}
						checkQueue={checkQueue}
					/>
				) : (
					<OverviewPullRequestActions
						checkQueue={checkQueue}
						voorman={voorman}
						rows={rows}
						voormanAlive={commands.voormanAlive}
						now={now}
					>
						<ForYouView
							projectName={forYou.projectName ?? sessions.projectName}
							projectId={forYou.projectId}
							model={model}
							loaded={{
								mockUps: questions.loaded,
								actions: forYou.actions.loaded,
							}}
							planEntries={planEntries}
							commands={commands}
							rows={rows}
							statusState={sessions.statusState}
							plansState={forYou.plansState}
							asOf={forYou.asOf}
							now={now}
							workspaceNames={projectNames}
							view={view}
							state={state}
							onStateChange={(patch) => onStateChange({ ...state, ...patch })}
							onOpenPlan={openPlan}
							actions={actions}
							renderAction={renderActionRow}
							renderMockUp={renderMockUpRow}
							renderQuestions={renderQuestionRow}
							justAnswered={questions.justAnswered}
							voormanRound={voormanRound}
							onWithdraw={questions.withdraw}
							onRetryAnswers={questions.answer}
							live={live}
							recent={recent}
							checks={checks}
							checkWarnings={checkQueue.warnings}
							report={report}
							planner={{ board: planner.state, controls: planner.controls }}
						/>
					</OverviewPullRequestActions>
				)}
			</div>
		</SelectableText>
	);
}
