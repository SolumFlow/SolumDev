import { useCallback, useMemo } from "react";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import type { OverviewPaneState, OverviewView } from "../../../../types";
import { QuestionCard } from "../QuestionCard";
import { useSessionActions } from "../SessionsPane/hooks/useSessionActions";
import type { SessionRow } from "../SessionsPane/utils/deriveSessionRows";
import {
	type ActionMutations,
	ForYouActionCard,
} from "./components/ForYouActionCard";
import { ForYouView } from "./components/ForYouView";
import { PlanDetail } from "./components/PlanDetail";
import type { PlanTableEntry } from "./components/PlanTable";
import { useOverviewData } from "./hooks/useOverviewData";
import { usePlanCommands } from "./hooks/usePlanCommands";
import { useRecentChanges } from "./hooks/useRecentChanges";
import { chooseRunWorkspace } from "./utils/chooseRunWorkspace";
import { planStatus } from "./utils/planStatus";
import { snapshotOf } from "./utils/recentChanges";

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
				? `${activity.phase.current}/${activity.phase.total}`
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
	const { rows } = sessions;
	const actions = useSessionActions();
	const commands = usePlanCommands({
		rows,
		now: sessions.now,
		projectId: forYou.projectId,
		sendMessage: actions.sendMessage,
		marks,
	});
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
			const planWorkspaceId =
				model.plans.find((entry) => entry.plan.key === action.plan)
					?.workspaceId ?? null;
			return mutations ? (
				<ForYouActionCard
					action={action}
					now={now}
					runWorkspace={chooseRunWorkspace(
						action,
						planWorkspaceId,
						forYou.workspaces,
					)}
					mutations={mutations}
				/>
			) : null;
		},
		[now, mutations, model.plans, forYou.workspaces],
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
	const selected = findSelected(planEntries);
	const openPlan = (key: string | undefined) => {
		const { plan: _closed, ...rest } = state;
		onStateChange(key ? { ...rest, plan: key } : rest);
	};

	return (
		<div className="@container h-full min-w-0 flex-1 overflow-y-auto">
			<div className="mx-auto flex max-w-[1180px] flex-col gap-6 p-5 text-[13px]">
				{selected ? (
					<PlanDetail
						entry={selected}
						commands={commands}
						actions={actions}
						now={sessions.now}
						projectName={forYou.projectName}
						onBack={() => openPlan(undefined)}
						renderAction={renderAction}
						renderQuestions={renderQuestions}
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
						renderAction={renderAction}
						renderQuestions={renderQuestions}
						onWithdraw={questions.withdraw}
						live={live}
						recent={recent}
					/>
				)}
			</div>
		</div>
	);
}
