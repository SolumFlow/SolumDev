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
		"border-sky-600 bg-sky-600/10 text-sky-800 dark:border-sky-400 dark:text-sky-300",
	you: "border-amber-500 bg-amber-500/10 text-amber-800 dark:text-amber-300",
	later: "border-border border-dashed text-muted-foreground",
};

interface PhaseChipsProps {
	phases: ModelPhase[];
	onJump: (n: number) => void;
}

/** Every phase as a chip with its number and title; a click jumps to it. */
export function PhaseChips({ phases, onJump }: PhaseChipsProps) {
	const { t } = useLingui();
	return (
		<ol
			aria-label={t({ message: "Phases" })}
			className="m-0 flex list-none flex-wrap gap-1.5 p-0"
		>
			{phases.map((phase) => (
				<li key={phase.n} className="min-w-0">
					<Tooltip>
						<TooltipTrigger asChild>
							<button
								type="button"
								onClick={() => onJump(phase.n)}
								className={cn(
									"flex w-36 min-w-0 flex-col items-start rounded-md border px-2 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
									CHIP_CLASS[phase.state],
								)}
							>
								<span className="text-[10.5px] font-semibold uppercase tracking-wide">
									{t({ message: `Phase ${phase.n}` })}
								</span>
								<span className="w-full truncate text-xs">{phase.title}</span>
							</button>
						</TooltipTrigger>
						<TooltipContent side="bottom">{phase.title}</TooltipContent>
					</Tooltip>
				</li>
			))}
		</ol>
	);
}
