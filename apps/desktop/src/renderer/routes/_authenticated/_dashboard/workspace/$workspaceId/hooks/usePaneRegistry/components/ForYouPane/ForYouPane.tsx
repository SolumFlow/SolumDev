import { Trans } from "@lingui/react/macro";
import { useCallback } from "react";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { focusQuestionCard, QuestionCard } from "../QuestionCard";
import { ActionCard, actionCardId } from "./components/ActionCard";
import { ForYouOverview } from "./components/ForYouOverview";
import { PlanDetail } from "./components/PlanDetail";
import { useForYouData } from "./hooks/useForYouData";
import type { FirstThing } from "./utils/buildForYouModel";

const FOCUS_DELAY_MS = 50;

interface ForYouPaneProps {
	workspaceId: string;
	/** The plan folder, or its title, whose detail page is open. */
	plan?: string;
	onOpenPlan: (plan: string | undefined) => void;
}

function focusLater(id: string): void {
	setTimeout(() => {
		const element = document.getElementById(id);
		element?.scrollIntoView({ block: "nearest", behavior: "smooth" });
		element?.focus({ preventScroll: true });
	}, FOCUS_DELAY_MS);
}

/** Plans of this project with what waits on the user, and the actions to do. */
export function ForYouPane({ workspaceId, plan, onOpenPlan }: ForYouPaneProps) {
	const data = useForYouData(workspaceId);
	const { model, now, questions, workspaceNames } = data;
	const selected = plan
		? (model.plans.find((entry) => entry.plan.key === plan) ??
			model.plans.find((entry) => entry.plan.title === plan))
		: undefined;

	const renderAction = useCallback(
		(action: ForYouAction) => <ActionCard action={action} now={now} />,
		[now],
	);
	const renderQuestions = useCallback(
		(set: SessionQuestionSet) => (
			<QuestionCard
				set={set}
				sessionName={workspaceNames.get(set.workspaceId) ?? set.workspaceId}
				context={null}
				failed={false}
				now={now}
				onSend={(answers) => questions.answer(set, answers)}
			/>
		),
		[now, questions, workspaceNames],
	);
	const openThing = (thing: FirstThing<ForYouAction, SessionQuestionSet>) => {
		if (thing.planKey) onOpenPlan(thing.planKey);
		if (thing.kind === "action") focusLater(actionCardId(thing.action.id));
		else
			setTimeout(
				() => focusQuestionCard(thing.set.workspaceId),
				FOCUS_DELAY_MS,
			);
	};

	return (
		<div className="@container h-full min-w-0 flex-1 overflow-y-auto">
			<div className="mx-auto flex max-w-[1180px] flex-col gap-6 p-5 text-[13px]">
				{selected ? (
					<PlanDetail
						model={selected}
						projectName={data.projectName}
						onBack={() => onOpenPlan(undefined)}
						renderAction={renderAction}
						renderQuestions={renderQuestions}
					/>
				) : (
					<>
						<ForYouOverview
							model={model}
							now={now}
							asOf={data.asOf}
							plansState={data.plansState}
							onOpenPlan={onOpenPlan}
							onOpenThing={openThing}
						/>
						{(model.looseActions.length > 0 ||
							model.looseQuestionSets.length > 0) && (
							<section
								aria-labelledby="for-you-loose"
								className="flex flex-col gap-3"
							>
								<h2
									id="for-you-loose"
									className="m-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
								>
									<Trans>Without a plan</Trans>
								</h2>
								<div className="grid items-start gap-3 @[900px]:grid-cols-2">
									{model.looseQuestionSets.map((set) => (
										<div key={set.id}>{renderQuestions(set)}</div>
									))}
									{model.looseActions.map((action) => (
										<div key={action.id}>{renderAction(action)}</div>
									))}
								</div>
							</section>
						)}
					</>
				)}
			</div>
		</div>
	);
}
