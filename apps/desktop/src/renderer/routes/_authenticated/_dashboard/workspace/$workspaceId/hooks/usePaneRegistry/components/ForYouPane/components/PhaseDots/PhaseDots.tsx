import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import type { ModelPhase } from "../../utils/buildForYouModel";
import { type PhaseTone, phaseTone } from "../../utils/phaseTone";

const TONE_CLASS: Record<PhaseTone, string> = {
	done: "border-green-600 bg-green-600",
	you: "border-orange-500 bg-orange-500",
	failed: "border-red-600 bg-red-600",
	working: "border-yellow-500 bg-yellow-500",
	check: "border-sky-500 bg-sky-500",
	merge: "border-violet-500 bg-violet-500",
	idle: "border-yellow-500 bg-transparent",
	quiet: "border-border bg-transparent",
};

interface PhaseDotsProps {
	phases: ReadonlyArray<ModelPhase>;
	className?: string;
}

/** One small round dot per phase, in the tint of what holds that phase. */
export function PhaseDots({ phases, className }: PhaseDotsProps) {
	const { t } = useLingui();
	const done = phases.filter(
		(phase) => phase.status.progress === "done",
	).length;
	return (
		<ul
			aria-label={t({ message: `${done} of ${phases.length} phases done` })}
			className={cn(
				"m-0 flex list-none flex-wrap items-center gap-0.5 p-0",
				className,
			)}
		>
			{phases.map((phase, index) => (
				<li
					key={`${phase.n}:${index}`}
					title={t({ message: `Phase ${phase.n} · ${phase.title}` })}
					className={cn(
						"size-1.5 rounded-full border-[1.3px]",
						TONE_CLASS[phaseTone(phase)],
					)}
				/>
			))}
		</ul>
	);
}
