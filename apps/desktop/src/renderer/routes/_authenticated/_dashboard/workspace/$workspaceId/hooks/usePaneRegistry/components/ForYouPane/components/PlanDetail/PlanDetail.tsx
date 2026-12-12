import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { type ReactNode, useState } from "react";
import { LuChevronLeft } from "react-icons/lu";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import type { SessionActions } from "../../../SessionsPane/hooks/useSessionActions";
import type { PlanCommands } from "../../hooks/usePlanCommands";
import { usePlanRouteText } from "../../hooks/usePlanRouteText";
import { planMessageSuggestions } from "../../utils/planMessage";
import { roadToDone } from "../../utils/roadToDone";
import { actionCardId } from "../ActionCard";
import type { PlanTableEntry } from "../PlanTable";
import { phaseStepId, RoadToDone } from "../RoadToDone";
import { PhaseChips } from "./components/PhaseChips";
import { PlanMessageBox } from "./components/PlanMessageBox";
import { PlanStatusBar } from "./components/PlanStatusBar";

interface PlanDetailProps {
	entry: PlanTableEntry;
	commands: PlanCommands;
	actions: SessionActions;
	now: number;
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
	entry,
	commands,
	actions,
	now,
	projectName,
	onBack,
	renderAction,
	renderQuestions,
}: PlanDetailProps) {
	const { t, i18n } = useLingui();
	const routeText = usePlanRouteText();
	const { model, status } = entry;
	const [doneOpen, setDoneOpen] = useState(false);
	const steps = roadToDone(model);
	const donePhases = model.phases.filter((phase) => phase.state === "done");
	const total = model.phases.length;
	const done = model.doneCount;
	const hasWork = model.openActions.length > 0 || model.questionSets.length > 0;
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
	const workingPhases = new Set(
		model.phases
			.filter(
				(phase) =>
					phase.state === "running" &&
					rowsOfPhase(phase.n).some((row) => row.agentStatus === "working"),
			)
			.map((phase) => phase.n),
	);
	const jumpToPhase = (n: number) => {
		const done = model.phases.find((phase) => phase.n === n)?.state === "done";
		if (done) setDoneOpen(true);
		requestAnimationFrame(() => {
			const target = document.getElementById(phaseStepId(n));
			target?.scrollIntoView({ block: "nearest", behavior: "smooth" });
			target?.focus({ preventScroll: true });
		});
	};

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
					<div className="flex flex-col gap-1.5">
						<span className="text-xs tabular-nums text-muted-foreground">
							{t({ message: `${done} of ${total} phases done` })}
						</span>
						<PhaseChips
							phases={model.phases}
							workingPhases={workingPhases}
							onJump={jumpToPhase}
						/>
					</div>
				)}
			</header>
			<PlanStatusBar entry={entry} commands={commands} now={now} />
			{status.kind !== "done" && (
				<PlanMessageBox
					suggestions={planMessageSuggestions(model, status).map((item) =>
						i18n._(item),
					)}
					routeText={routeText(commands.routeFor("look", entry), "look")}
					onSend={(text) => commands.sendText(text, entry)}
				/>
			)}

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
						rowsOfPhase={rowsOfPhase}
						now={now}
						actions={actions}
						doneOpen={doneOpen}
						onDoneOpenChange={setDoneOpen}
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
