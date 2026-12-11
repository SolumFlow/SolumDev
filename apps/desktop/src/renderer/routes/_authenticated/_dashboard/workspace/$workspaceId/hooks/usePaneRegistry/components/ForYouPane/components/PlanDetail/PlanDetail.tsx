import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { LuChevronLeft } from "react-icons/lu";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import type { ModelPlan } from "../../utils/buildForYouModel";
import { roadToDone } from "../../utils/roadToDone";
import { actionCardId } from "../ActionCard";
import { PhaseBar } from "../PhaseBar";
import { RoadToDone } from "../RoadToDone";

interface PlanDetailProps {
	model: ModelPlan<ForYouAction, SessionQuestionSet>;
	projectName: string | null;
	onBack: () => void;
	renderAction: (action: ForYouAction) => ReactNode;
	renderQuestions: (set: SessionQuestionSet) => ReactNode;
}

function focusActionCard(actionId: string): void {
	const card = document.getElementById(actionCardId(actionId));
	card?.scrollIntoView({ block: "nearest", behavior: "smooth" });
	card?.focus({ preventScroll: true });
}

/** One plan: the road to done on the left, what you do on the right. */
export function PlanDetail({
	model,
	projectName,
	onBack,
	renderAction,
	renderQuestions,
}: PlanDetailProps) {
	const { t } = useLingui();
	const steps = roadToDone(model);
	const donePhases = model.phases.filter((phase) => phase.state === "done");
	const total = model.phases.length;
	const done = model.doneCount;
	const hasWork = model.openActions.length > 0 || model.questionSets.length > 0;

	return (
		<div className="flex flex-col gap-5">
			<header className="flex flex-col gap-2">
				<button
					type="button"
					onClick={onBack}
					className="flex w-fit items-center gap-1 rounded text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
				>
					<LuChevronLeft className="size-3.5" />
					<Trans>For you</Trans>
				</button>
				<div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
					<h1 className="m-0 text-lg font-semibold">{model.plan.title}</h1>
					{projectName && (
						<span className="ml-auto rounded border border-border px-1.5 text-[11.5px] text-muted-foreground">
							{projectName}
						</span>
					)}
				</div>
				{model.plan.description && (
					<p className="m-0 max-w-[75ch] text-xs text-muted-foreground">
						{model.plan.description}
					</p>
				)}
				{total > 0 && (
					<div className="flex items-center gap-3">
						<PhaseBar phases={model.phases} className="h-2 flex-1" />
						<span className="text-xs tabular-nums text-muted-foreground">
							{t({ message: `${done} of ${total} phases done` })}
						</span>
					</div>
				)}
			</header>

			<div className="grid items-start gap-6 @[760px]:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
				<section aria-labelledby="for-you-road" className="flex flex-col gap-3">
					<h2
						id="for-you-road"
						className="m-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
					>
						<Trans>What still has to happen</Trans>
					</h2>
					{total === 0 && (
						<p className="m-0 text-xs text-muted-foreground">
							<Trans>This plan has no phase files.</Trans>
						</p>
					)}
					<RoadToDone
						steps={steps}
						donePhases={donePhases}
						onFocusAction={focusActionCard}
					/>
				</section>
				<section aria-labelledby="for-you-work" className="flex flex-col gap-3">
					<h2
						id="for-you-work"
						className="m-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
					>
						<Trans>What you do</Trans>
					</h2>
					{!hasWork && (
						<p className="m-0 rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
							<Trans>Nothing waits on you in this plan.</Trans>
						</p>
					)}
					{model.questionSets.map((set) => (
						<div key={set.id}>{renderQuestions(set)}</div>
					))}
					{model.openActions.map((action) => (
						<div key={action.id}>{renderAction(action)}</div>
					))}
					{model.closedActions.length > 0 && (
						<details className="text-xs">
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
				</section>
			</div>
		</div>
	);
}
