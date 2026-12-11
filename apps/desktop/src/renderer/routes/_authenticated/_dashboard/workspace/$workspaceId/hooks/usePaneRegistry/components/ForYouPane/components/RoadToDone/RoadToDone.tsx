import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import type { ModelPhase } from "../../utils/buildForYouModel";
import type { RoadActor, RoadStep } from "../../utils/roadToDone";

interface RoadToDoneProps {
	steps: RoadStep<ForYouAction, SessionQuestionSet>[];
	donePhases: ModelPhase[];
	onFocusAction: (actionId: string) => void;
}

const DOT_CLASS: Record<RoadActor, string> = {
	you: "border-amber-500",
	session: "border-muted-foreground/50",
	release: "border-emerald-700 dark:border-emerald-400",
	later: "border-muted-foreground/40 border-dashed",
	done: "border-emerald-700 bg-emerald-700 dark:border-emerald-400 dark:bg-emerald-400",
};

function questionTitle(set: SessionQuestionSet): string {
	const first = set.questions[0] as { question?: string } | undefined;
	return first?.question ?? "";
}

/** The steps until the plan is done, with who does each one. */
export function RoadToDone({
	steps,
	donePhases,
	onFocusAction,
}: RoadToDoneProps) {
	const { t } = useLingui();
	const actorLabel: Record<RoadActor, string> = {
		you: t({ message: "You" }),
		session: t({ message: "Session" }),
		release: t({ message: "Release" }),
		later: t({ message: "Later" }),
		done: "",
	};

	function body(step: RoadStep<ForYouAction, SessionQuestionSet>): {
		title: ReactNode;
		note: string | null;
	} {
		switch (step.kind) {
			case "action":
				return {
					title: (
						<button
							type="button"
							onClick={() => onFocusAction(step.action.id)}
							className="text-left underline decoration-border underline-offset-4 hover:decoration-current"
						>
							{step.action.title}
						</button>
					),
					note: step.action.ready
						? step.action.minutes
							? t({
									message: plural(step.action.minutes, {
										one: "# minute",
										other: "# minutes",
									}),
								})
							: null
						: t({ message: "after the wait above" }),
				};
			case "questions":
				return {
					title: questionTitle(step.set),
					note: t({ message: "a question from the session" }),
				};
			case "phase":
				return {
					title: t({
						message: `Phase ${step.phase.n} · ${step.phase.title}`,
					}),
					note: step.phase.sessionName
						? t({ message: `${step.phase.sessionName} works on it` })
						: step.phase.state === "you"
							? t({ message: "as soon as you are done" })
							: step.phase.state === "running"
								? t({ message: "running" })
								: t({ message: "not started" }),
				};
			case "wait":
				return {
					title:
						step.actor === "release"
							? t({ message: "The next release" })
							: t({ message: `Waits for: ${step.label}` }),
					note: null,
				};
			case "done":
				return { title: t({ message: "Plan done" }), note: null };
		}
	}

	return (
		<div className="flex flex-col gap-3">
			<ol className="m-0 flex list-none flex-col p-0">
				{steps.map((step, index) => {
					const { title, note } = body(step);
					const last = index === steps.length - 1;
					return (
						<li
							key={stepKey(step, index)}
							className="grid grid-cols-[14px_4.5rem_minmax(0,1fr)] gap-x-2.5"
						>
							<span className="flex flex-col items-center">
								<span
									className={cn(
										"mt-0.5 size-3 shrink-0 rounded-full border-2 bg-card",
										DOT_CLASS[step.actor],
									)}
								/>
								{!last && <span className="w-px flex-1 bg-border" />}
							</span>
							<span
								className={cn(
									"pt-px text-[10.5px] font-semibold uppercase tracking-wide",
									step.actor === "you"
										? "text-amber-700 dark:text-amber-400"
										: "text-muted-foreground",
								)}
							>
								{actorLabel[step.actor]}
							</span>
							<span
								className={cn(
									"flex flex-col pb-4",
									step.kind === "done" &&
										"font-semibold text-emerald-700 dark:text-emerald-400",
								)}
							>
								<span className="font-medium">{title}</span>
								{note && (
									<span className="text-[11.5px] text-muted-foreground">
										{note}
									</span>
								)}
							</span>
						</li>
					);
				})}
			</ol>
			{donePhases.length > 0 && (
				<details className="text-xs text-muted-foreground">
					<summary className="cursor-pointer select-none">
						{t({
							message: plural(donePhases.length, {
								one: "# phase done",
								other: "# phases done",
							}),
						})}
					</summary>
					<ul className="mt-1.5 flex list-none flex-col gap-1 p-0 pl-4">
						{donePhases.map((phase) => (
							<li key={phase.n}>
								<Trans>
									Phase {phase.n} · {phase.title}
								</Trans>
							</li>
						))}
					</ul>
				</details>
			)}
		</div>
	);
}

function stepKey(
	step: RoadStep<ForYouAction, SessionQuestionSet>,
	index: number,
): string {
	switch (step.kind) {
		case "action":
			return `action-${step.action.id}`;
		case "questions":
			return `questions-${step.set.id}`;
		case "phase":
			return `phase-${step.phase.n}`;
		case "wait":
			return `wait-${step.label}-${index}`;
		case "done":
			return "done";
	}
}
