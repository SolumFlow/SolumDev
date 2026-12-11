import { Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import type { OverviewView } from "../../../../../../types";
import { SessionsList } from "../../../SessionsPane/components/SessionsList";
import { VoormanCard } from "../../../SessionsPane/components/VoormanCard";
import type { SessionActions } from "../../../SessionsPane/hooks/useSessionActions";
import type { SessionStatusState } from "../../../SessionsPane/hooks/useSessionStatus";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import type { ForYouModel } from "../../utils/buildForYouModel";
import { FirstThis } from "../FirstThis";
import { ForYouTabs } from "../ForYouTabs";
import { OverviewHeader } from "../OverviewHeader";
import { PlanList } from "../PlanList";

export interface ForYouViewProps {
	projectName: string | null;
	model: ForYouModel<ForYouAction, SessionQuestionSet>;
	rows: SessionRow[];
	statusState: SessionStatusState;
	plansState: "loading" | "ready" | "unavailable";
	asOf: { ref: string; fetchedAt: number | null } | null;
	now: number;
	workspaceNames: ReadonlyMap<string, string>;
	view: OverviewView;
	onViewChange: (view: OverviewView) => void;
	onOpenPlan: (key: string) => void;
	actions: SessionActions;
	renderAction: (action: ForYouAction) => ReactNode;
	renderQuestions: (set: SessionQuestionSet) => ReactNode;
	onWithdraw: (setId: string) => Promise<void>;
}

/** The For you tab: what waits on the user once, then plans or sessions. */
export function ForYouView({
	projectName,
	model,
	rows,
	statusState,
	plansState,
	asOf,
	now,
	workspaceNames,
	view,
	onViewChange,
	onOpenPlan,
	actions,
	renderAction,
	renderQuestions,
	onWithdraw,
}: ForYouViewProps) {
	const voorman =
		rows.find(
			(row) =>
				row.activity && !row.activity.unreadable && row.activity.isVoorman,
		) ?? null;
	return (
		<div className="flex flex-col gap-6">
			<OverviewHeader projectName={projectName} model={model} />
			{statusState === "unavailable" && (
				<output className="block rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
					<Trans>
						The host service does not answer, so plan, checks and worktree are
						missing. Agent status and ports stay live.
					</Trans>
				</output>
			)}
			{voorman && <VoormanCard row={voorman} now={now} actions={actions} />}
			<FirstThis
				model={model}
				workspaceNames={workspaceNames}
				renderAction={renderAction}
				renderQuestions={renderQuestions}
				onWithdraw={onWithdraw}
			/>
			<ForYouTabs
				view={view}
				onViewChange={onViewChange}
				planCount={model.plans.length}
				sessionCount={rows.length - (voorman ? 1 : 0)}
				plans={
					<PlanList
						plans={model.plans}
						now={now}
						asOf={asOf}
						plansState={plansState}
						onOpenPlan={onOpenPlan}
					/>
				}
				sessions={
					<SessionsList
						rows={rows}
						projectName={projectName}
						statusState={statusState}
						now={now}
						actions={actions}
					/>
				}
			/>
		</div>
	);
}
