import { useLingui } from "@lingui/react/macro";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import type {
	ModelPhase,
	PhaseState,
} from "../../../../utils/buildForYouModel";

const CHIP_CLASS: Record<PhaseState, string> = {
	done: "border-emerald-700/50 bg-emerald-700/10 text-emerald-800 dark:border-emerald-400/50 dark:text-emerald-300",
	running:
		"border-yellow-500 bg-yellow-400/15 text-yellow-800 dark:border-yellow-300/70 dark:text-yellow-300",
	you: "border-orange-500 bg-orange-500/10 text-orange-800 dark:text-orange-300",
	later: "border-border border-dashed text-muted-foreground",
};

interface PhaseChipsProps {
	phases: ModelPhase[];
	/** Phases whose session's agent works right now; their border moves. */
	workingPhases: ReadonlySet<number>;
	onJump: (n: number) => void;
}

/** Every phase as a chip with its number and title; a click jumps to it. */
export function PhaseChips({ phases, workingPhases, onJump }: PhaseChipsProps) {
	const { t } = useLingui();
	return (
		<ol
			aria-label={t({ message: "Phases" })}
			className="m-0 flex list-none flex-wrap gap-1.5 p-0"
		>
			{phases.map((phase) => {
				const working = phase.state === "running" && workingPhases.has(phase.n);
				const title = phase.title;
				return (
					<li key={phase.n} className="min-w-0">
						<Tooltip>
							<TooltipTrigger asChild>
								<button
									type="button"
									onClick={() => onJump(phase.n)}
									className={cn(
										"relative isolate flex w-36 min-w-0 flex-col items-start overflow-hidden rounded-md border px-2 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
										CHIP_CLASS[phase.state],
										working &&
											"border-transparent motion-reduce:border-yellow-500 dark:motion-reduce:border-yellow-300/70",
									)}
								>
									{working && (
										<>
											<span
												aria-hidden
												className="pointer-events-none absolute top-1/2 left-1/2 -z-20 -mt-[90px] -ml-[90px] size-[180px] animate-[spin_2.4s_linear_infinite] bg-[conic-gradient(rgb(234_179_8/0.35)_0deg_200deg,rgb(250_204_21)_290deg,rgb(234_179_8/0.35)_360deg)] motion-reduce:hidden"
											/>
											<span
												aria-hidden
												className="pointer-events-none absolute inset-[1.5px] -z-10 rounded-[5px] bg-card motion-reduce:hidden"
											/>
											<span
												aria-hidden
												className="pointer-events-none absolute inset-[1.5px] -z-10 rounded-[5px] bg-yellow-400/15 motion-reduce:hidden"
											/>
										</>
									)}
									<span className="text-[10.5px] font-semibold uppercase tracking-wide">
										{t({ message: `Phase ${phase.n}` })}
									</span>
									<span className="w-full truncate text-xs">{phase.title}</span>
								</button>
							</TooltipTrigger>
							<TooltipContent side="bottom">
								{working
									? t({ message: `${title} · works on it now` })
									: phase.title}
							</TooltipContent>
						</Tooltip>
					</li>
				);
			})}
		</ol>
	);
}
