import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import type { ModelPhase, PhaseState } from "../../utils/buildForYouModel";

const STATE_CLASS: Record<PhaseState, string> = {
	done: "bg-emerald-700 dark:bg-emerald-400",
	running: "border border-sky-600 bg-sky-600/25 dark:border-sky-400",
	you: "bg-amber-500",
	later: "border border-border",
};

interface PhaseBarProps {
	phases: Pick<ModelPhase, "n" | "state" | "title">[];
	className?: string;
}

/** One block per phase: done, running, waiting on you, or not started. */
export function PhaseBar({ phases, className }: PhaseBarProps) {
	const { t } = useLingui();
	const done = phases.filter((phase) => phase.state === "done").length;
	const total = phases.length;
	return (
		<span
			role="img"
			aria-label={t({ message: `${done} of ${total} phases done` })}
			className={cn("flex h-1.5 items-stretch gap-0.5", className)}
		>
			{phases.map((phase) => (
				<span
					key={phase.n}
					title={`${phase.n} · ${phase.title}`}
					className={cn(
						"min-w-1 flex-1 rounded-full",
						STATE_CLASS[phase.state],
					)}
				/>
			))}
		</span>
	);
}
