import { type ReactNode, useCallback, useMemo } from "react";
import { electronTrpc } from "renderer/lib/electron-trpc";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import type { OverviewPaneState, OverviewView } from "../../../../types";
import { useLiveAgents } from "../SessionsPane/hooks/useLiveAgents";
import { useSessionActions } from "../SessionsPane/hooks/useSessionActions";
import { ChecksTab } from "./components/ChecksTab";
import type { WaitingRowControl } from "./components/FirstThis";
import {
	type ActionMutations,
	ForYouActionCard,
} from "./components/ForYouActionCard";
import { isOverviewView } from "./components/ForYouTabs";
import { ForYouView } from "./components/ForYouView";
import { MorningReport } from "./components/MorningReport";
import { PlanDetail } from "./components/PlanDetail";
import type { PlanTableEntry } from "./components/PlanTable";
import { ProposalList, splitProposals } from "./components/ProposalList";
import { QuestionRow } from "./components/QuestionRow";
import { SelectableText } from "./components/SelectableText";
import { WaitingMeta } from "./components/WaitingMeta";
import { useCheckQueue } from "./hooks/useCheckQueue";
import { useOverviewData } from "./hooks/useOverviewData";
import { usePlanCommands } from "./hooks/usePlanCommands";
import { usePlannerBoard } from "./hooks/usePlannerBoard";
import { useProposals } from "./hooks/useProposals";
import { useRecentChanges } from "./hooks/useRecentChanges";
import { useSessionReports } from "./hooks/useSessionReports";
import { useVoormanBoard } from "./hooks/useVoormanBoard";
import { OverviewPullRequestActions } from "./providers/OverviewPullRequestActions";
import { chooseRunWorkspace } from "./utils/chooseRunWorkspace";
import { mergeState } from "./utils/mergeState";
import { planStatus } from "./utils/planStatus";
import { snapshotOf } from "./utils/recentChanges";
import { repairSessionsOf, repairState } from "./utils/repairState";

interface ForYouPaneProps {
	workspaceId: string;
	state: OverviewPaneState;
	/** The view of a pane that never chose one: an older Sessions tab opens on sessions. */
	defaultView: OverviewView;
	onStateChange: (state: OverviewPaneState) => void;
	/** Opens a page in a tab of this workspace. */
	onOpenPage: (slug: string) => void;
}

/** What waits on the user in this project, then its plans or its sessions. */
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
	const { model, now } = forYou;
	const voorman = useVoormanBoard(forYou.projectId);
	const planner = usePlannerBoard();
	const proposals = useProposals();
	const { rows } = sessions;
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
				/>
			) : null,
		[now, mutations, forYou.workspaces],
	);
	const renderQuestionRow = useCallback(
		(set: SessionQuestionSet, meta: ReactNode, row?: WaitingRowControl) => {
			const session = rowById.get(set.workspaceId);
			return (
				<QuestionRow
					set={set}
					sessionName={
						session?.name ??
						forYou.workspaceNames.get(set.workspaceId) ??
						set.workspaceId
					}
					failed={session?.waitingOn.kind === "failed"}
					meta={meta}
					chip={row?.chip}
					open={row?.open ?? true}
					onToggle={row?.onToggle}
					onSend={(answers) => questions.answer(set, answers)}
					onOpenLink={({ slug, url }) =>
						slug ? onOpenPage(slug) : openUrl(url)
					}
					onDismiss={() => questions.withdraw(set.id)}
					onSaveDraft={(answers) => questions.saveDraft(set.id, answers)}
					onPark={(parked) => questions.park(set.id, parked)}
				/>
			);
		},
		[questions, rowById, forYou.workspaceNames, onOpenPage, openUrl],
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
			renderQuestionRow(
				set,
				<WaitingMeta
					chip={null}
					planTitle={null}
					phase={set.reported?.phase ?? null}
					at={set.askedAt}
				/>,
			),
		[renderQuestionRow],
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
	const view = isOverviewView(state.view) ? state.view : defaultView;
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
						waitingCount={model.first.length}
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
						onShowWaiting={() => {
							if (state.waitingFilter)
								onStateChange({ ...state, waitingFilter: undefined });
							requestAnimationFrame(() =>
								document
									.getElementById("for-you-first")
									?.scrollIntoView({ behavior: "smooth", block: "start" }),
							);
						}}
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
				now={sessions.now}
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
						now={sessions.now}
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
						now={sessions.now}
					>
						<ForYouView
							projectName={forYou.projectName ?? sessions.projectName}
							projectId={forYou.projectId}
							model={model}
							planEntries={planEntries}
							commands={commands}
							rows={rows}
							statusState={sessions.statusState}
							plansState={forYou.plansState}
							asOf={forYou.asOf}
							now={sessions.now}
							workspaceNames={projectNames}
							state={state}
							onStateChange={(patch) => onStateChange({ ...state, ...patch })}
							defaultView={defaultView}
							onOpenPlan={openPlan}
							actions={actions}
							renderAction={renderActionRow}
							renderQuestions={renderQuestionRow}
							voormanRound={voormanRound}
							onWithdraw={questions.withdraw}
							onRetryAnswers={questions.answer}
							live={live}
							recent={recent}
							checks={checks}
							checkWarnings={checkQueue.warnings}
							report={report}
							planner={{ board: planner.state, controls: planner.controls }}
							proposals={
								proposals
									? {
											count:
												proposals.answer.linked?.items.length ??
												splitProposals(
													proposals.answer.list?.proposals ?? [],
													now,
												).open.length,
											content: (
												<ProposalList
													proposals={proposals}
													now={now}
													onOpenUrl={(url) => openUrl(url)}
												/>
											),
										}
									: undefined
							}
						/>
					</OverviewPullRequestActions>
				)}
			</div>
		</SelectableText>
	);
}
