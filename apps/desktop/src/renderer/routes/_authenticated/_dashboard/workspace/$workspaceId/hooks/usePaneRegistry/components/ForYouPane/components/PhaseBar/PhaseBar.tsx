import { useLingui } from "@lingui/react/macro";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import type { ModelPhase, PhaseState } from "../../utils/buildForYouModel";

const STATE_CLASS: Record<PhaseState, string> = {
	done: "bg-emerald-700 dark:bg-emerald-400",
	running:
		"border border-yellow-500 bg-yellow-400 dark:border-yellow-300 dark:bg-yellow-300",
	you: "bg-orange-500",
	later: "border border-border",
};

type BarPhase = Pick<ModelPhase, "n" | "state" | "title"> &
	Partial<Pick<ModelPhase, "sessionName" | "sessionWorking">>;

const IDLE_CLASS = "border border-yellow-500 dark:border-yellow-300";

/** Started in a session whose agent does not work now. */
function isIdle(phase: BarPhase): boolean {
	return (
		phase.state === "running" &&
		Boolean(phase.sessionName) &&
		phase.sessionWorking === false
	);
}

interface PhaseBarProps {
	phases: BarPhase[];
	className?: string;
	/** Jumps to a phase; without it a block only explains itself. */
	onPhaseClick?: (n: number) => void;
}

/** One block per phase: done, running, waiting on you, or not started. Hover or focus a block for its name. */
export function PhaseBar({ phases, className, onPhaseClick }: PhaseBarProps) {
	const { t } = useLingui();
	const done = phases.filter((phase) => phase.state === "done").length;
	const total = phases.length;
	const stateText = (phase: BarPhase): string => {
		switch (phase.state) {
			case "done":
				return t({ message: "done" });
			case "running":
				if (isIdle(phase))
					return t({ message: `${phase.sessionName} is idle` });
				return phase.sessionName
					? t({ message: `running in ${phase.sessionName}` })
					: t({ message: "started" });
			case "you":
				return t({ message: "waiting on you" });
			case "later":
				return t({ message: "not started" });
		}
	};
	return (
		<ul
			aria-label={t({ message: `${done} of ${total} phases done` })}
			className={cn(
				"m-0 flex h-1.5 list-none items-stretch gap-0.5 p-0",
				className,
			)}
		>
			{phases.map((phase, index) => {
				const heading = t({ message: `Phase ${phase.n} · ${phase.title}` });
				const state = stateText(phase);
				return (
					<li key={`${phase.n}:${index}`} className="flex min-w-1 flex-1">
						<Tooltip>
							<TooltipTrigger asChild>
								<button
									type="button"
									aria-label={`${heading}: ${state}`}
									onClick={
										onPhaseClick ? () => onPhaseClick(phase.n) : undefined
									}
									className={cn(
										"w-full rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
										!onPhaseClick && "cursor-default",
										isIdle(phase) ? IDLE_CLASS : STATE_CLASS[phase.state],
									)}
								/>
							</TooltipTrigger>
							<TooltipContent side="top" className="flex flex-col gap-0.5">
								<span className="font-medium">{heading}</span>
								<span className="opacity-80">{state}</span>
							</TooltipContent>
						</Tooltip>
					</li>
				);
			})}
		</ul>
	);
}
