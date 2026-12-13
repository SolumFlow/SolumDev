import { type ReactNode, useCallback, useMemo } from "react";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import type { OverviewPaneState, OverviewView } from "../../../../types";
import { QuestionCard } from "../QuestionCard";
import { useLiveAgents } from "../SessionsPane/hooks/useLiveAgents";
import { useSessionActions } from "../SessionsPane/hooks/useSessionActions";
import type { SessionRow } from "../SessionsPane/utils/deriveSessionRows";
import { CheckQueue } from "./components/CheckQueue";
import {
	type ActionMutations,
	ForYouActionCard,
} from "./components/ForYouActionCard";
import { isOverviewView } from "./components/ForYouTabs";
import { ForYouView } from "./components/ForYouView";
import { MorningReport } from "./components/MorningReport";
import { PlanDetail } from "./components/PlanDetail";
import { PlannerBoard } from "./components/PlannerBoard";
import type { PlanTableEntry } from "./components/PlanTable";
import { QuestionRow } from "./components/QuestionRow";
import { useCheckQueue } from "./hooks/useCheckQueue";
import { useOverviewData } from "./hooks/useOverviewData";
import { usePlanCommands } from "./hooks/usePlanCommands";
import { usePlannerBoard } from "./hooks/usePlannerBoard";
import { useRecentChanges } from "./hooks/useRecentChanges";
import { useSessionReports } from "./hooks/useSessionReports";
import { useVoormanBoard } from "./hooks/useVoormanBoard";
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
}

function phaseContext(row: SessionRow | undefined): string | null {
	const activity = row?.activity;
	if (!activity || activity.unreadable) return null;
	return (
		[
			activity.plan,
			activity.phase
				? [activity.phase.current, activity.phase.total]
						.filter((part) => part !== null)
						.join("/")
				: null,
		]
			.filter(Boolean)
			.join(" · ") || null
	);
}

/** What waits on the user in this project, then its plans or its sessions. */
export function ForYouPane({
	workspaceId,
	state,
	defaultView,
	onStateChange,
}: ForYouPaneProps) {
	const { questions, sessions, forYou, marks, live } =
		useOverviewData(workspaceId);
	const { model, now } = forYou;
	const voorman = useVoormanBoard(forYou.projectId);
	const planner = usePlannerBoard();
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
	const renderAction = useCallback(
		(action: ForYouAction) => {
			return mutations ? (
				<ForYouActionCard
					action={action}
					now={now}
					runWorkspace={chooseRunWorkspace(action, forYou.workspaces)}
					mutations={mutations}
				/>
			) : null;
		},
		[now, mutations, forYou.workspaces],
	);
	const renderQuestions = useCallback(
		(set: SessionQuestionSet) => {
			const row = rowById.get(set.workspaceId);
			return (
				<QuestionCard
					set={set}
					sessionName={
						row?.name ??
						forYou.workspaceNames.get(set.workspaceId) ??
						set.workspaceId
					}
					context={phaseContext(row)}
					failed={row?.waitingOn.kind === "failed"}
					now={now}
					onSend={(answers) => questions.answer(set, answers)}
					onDismiss={() => questions.withdraw(set.id)}
				/>
			);
		},
		[now, questions, rowById, forYou.workspaceNames],
	);
	const renderActionRow = useCallback(
		(action: ForYouAction, meta: ReactNode) =>
			mutations ? (
				<ForYouActionCard
					action={action}
					now={now}
					runWorkspace={chooseRunWorkspace(action, forYou.workspaces)}
					mutations={mutations}
					meta={meta}
				/>
			) : null,
		[now, mutations, forYou.workspaces],
	);
	const renderQuestionRow = useCallback(
		(set: SessionQuestionSet, meta: ReactNode) => {
			const row = rowById.get(set.workspaceId);
			return (
				<QuestionRow
					set={set}
					sessionName={
						row?.name ??
						forYou.workspaceNames.get(set.workspaceId) ??
						set.workspaceId
					}
					failed={row?.waitingOn.kind === "failed"}
					meta={meta}
					onSend={(answers) => questions.answer(set, answers)}
					onDismiss={() => questions.withdraw(set.id)}
				/>
			);
		},
		[questions, rowById, forYou.workspaceNames],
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
	const queueStatus = checkQueue.status;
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
						waiting={model.first.map((thing) =>
							thing.kind === "action"
								? {
										id: thing.id,
										text: thing.action.title,
										context: thing.planTitle,
										needed: thing.action.need ?? null,
										after: thing.action.after ?? null,
									}
								: {
										id: thing.id,
										text:
											thing.set.questions[0]?.question ??
											thing.set.questions[0]?.header ??
											"",
										context: thing.planTitle,
									},
						)}
						plans={planEntries.map((entry) => ({
							key: entry.model.plan.key,
							title: entry.model.plan.title,
							kind: entry.status.kind,
							phases: entry.model.phases,
						}))}
						pullRequests={reportPullRequests}
						toRepair={{
							count: redToRepair.length,
							onRepair: async () => {
								for (const pr of redToRepair) {
									await voorman.request("repair", {
										pr: pr.number,
										...(pr.repo ? { repo: pr.repo } : {}),
										...(pr.head ? { head: pr.head } : {}),
									});
								}
							},
						}}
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
						onShowChecks={() => onStateChange({ ...state, view: "checks" })}
						onOpenPlan={(key) => openPlan(key)}
						onShowWaiting={() =>
							document
								.getElementById("for-you-first")
								?.scrollIntoView({ behavior: "smooth", block: "start" })
						}
						onMarkRead={sessionReports.markRead}
						onReply={sessionReports.reply}
					/>
				),
			}
		: undefined;
	const checks =
		queueStatus && queueStatus.state !== "none"
			? {
					count: showingChecks
						? (liveCount ?? checkQueue.count)
						: (checkQueue.count ?? liveCount ?? null),
					content: (
						<CheckQueue
							status={queueStatus}
							reading={checkQueue.reading}
							readError={checkQueue.readError}
							now={sessions.now}
							pending={checkQueue.pending}
							onAllow={checkQueue.allow}
							onChange={(change) => void checkQueue.change(change)}
							onOpenLog={(logId) => void checkQueue.openLog(logId)}
							sessionOf={sessionOf}
							onOpenPlan={(key) => openPlan(key)}
						/>
					),
				}
			: undefined;
	const openPlan = (key: string | undefined) => {
		const { plan: _closed, ...rest } = state;
		onStateChange(key ? { ...rest, plan: key } : rest);
	};

	return (
		<div className="@container h-full min-w-0 flex-1 overflow-y-auto">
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
						renderAction={renderAction}
						renderQuestions={renderQuestions}
						voorman={voorman}
						checkQueue={checkQueue}
					/>
				) : (
					<ForYouView
						projectName={forYou.projectName ?? sessions.projectName}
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
						live={live}
						recent={recent}
						checks={checks}
						checkWarnings={checkQueue.warnings}
						report={report}
						planner={
							<PlannerBoard
								board={planner.state}
								onCommand={planner.controls.command}
								onEmergencyStop={planner.controls.emergencyStop}
								onMarkRead={planner.controls.markRead}
								onRetry={planner.controls.retry}
							/>
						}
					/>
				)}
			</div>
		</div>
	);
}
