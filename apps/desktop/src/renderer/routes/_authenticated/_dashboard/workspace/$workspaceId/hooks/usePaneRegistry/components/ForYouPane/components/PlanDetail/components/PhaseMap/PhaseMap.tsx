import { useLingui } from "@lingui/react/macro";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import type { PhaseMoveTone } from "../../../../utils/phaseMove";
import { ForYouCard } from "../../../ForYouCard";

export interface PhaseMapItem {
	n: number;
	title: string;
	/** What the phase does now, in words. */
	label: string;
	tone: PhaseMoveTone;
}

const SQUARE: Record<PhaseMoveTone, string> = {
	ok: "border-green-600/55 bg-green-600/15 text-green-700 dark:text-green-400",
	busy: "border-yellow-500/60 bg-yellow-400/15 text-yellow-800 dark:border-yellow-300/50 dark:text-yellow-300",
	info: "border-sky-500/55 bg-sky-500/15 text-sky-700 dark:text-sky-400",
	bad: "border-red-600/55 bg-red-600/10 text-red-700 dark:text-red-400",
	you: "border-orange-500/60 bg-orange-500/15 text-orange-700 dark:text-orange-400",
	paused:
		"border-violet-500/50 bg-violet-500/10 text-violet-700 dark:text-violet-300",
	mute: "border-border bg-card text-muted-foreground",
};

const LEGEND: { tone: PhaseMoveTone; swatch: string }[] = [
	{ tone: "ok", swatch: "bg-green-600" },
	{ tone: "busy", swatch: "bg-yellow-500" },
	{ tone: "info", swatch: "bg-sky-500" },
	{ tone: "bad", swatch: "bg-red-600" },
	{ tone: "you", swatch: "bg-orange-500" },
	{ tone: "paused", swatch: "bg-violet-500" },
	{ tone: "mute", swatch: "bg-border" },
];

interface PhaseMapProps {
	phases: PhaseMapItem[];
	selected: number | null;
	onSelect: (n: number) => void;
}

/** Every phase as a numbered square in its colour; a click opens that phase below. */
export function PhaseMap({ phases, selected, onSelect }: PhaseMapProps) {
	const { t } = useLingui();
	const legendText: Record<PhaseMoveTone, string> = {
		ok: t({ message: "done" }),
		busy: t({ message: "working" }),
		info: t({ message: "check" }),
		bad: t({ message: "red" }),
		you: t({ message: "waiting on you" }),
		paused: t({ message: "waiting for merge" }),
		mute: t({ message: "open", context: "phase not started" }),
	};
	return (
		<ForYouCard
			title={t({ message: "Phases" })}
			aside={
				<span className="text-xs text-muted-foreground">
					{t({ message: "click a number" })}
				</span>
			}
		>
			<ol
				aria-label={t({ message: "Phases" })}
				className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(36px,1fr))] gap-1.5 px-4 pt-3.5 pb-2.5"
			>
				{phases.map((phase, index) => {
					const n = phase.n;
					const title = phase.title;
					const label = phase.label;
					return (
						<li key={`${phase.n}:${index}`} className="min-w-0">
							<Tooltip>
								<TooltipTrigger asChild>
									<button
										type="button"
										aria-label={t({
											message: `Phase ${n}: ${title}, ${label}`,
										})}
										aria-pressed={selected === phase.n}
										onClick={() => onSelect(phase.n)}
										className={cn(
											"flex h-9 w-full items-center justify-center rounded-lg border-[1.5px] text-[12.5px] font-bold tabular-nums transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none motion-reduce:hover:translate-y-0",
											SQUARE[phase.tone],
											selected === phase.n &&
												"ring-2 ring-foreground ring-offset-2 ring-offset-card",
										)}
									>
										{phase.n}
									</button>
								</TooltipTrigger>
								<TooltipContent side="top">
									{t({ message: `${n}. ${title} · ${label}` })}
								</TooltipContent>
							</Tooltip>
						</li>
					);
				})}
			</ol>
			<ul className="m-0 flex list-none flex-wrap gap-x-3.5 gap-y-1 px-4 pb-3 text-[11.5px] text-muted-foreground">
				{LEGEND.map((item) => (
					<li key={item.tone} className="inline-flex items-center gap-1.5">
						<span
							aria-hidden
							className={cn("size-[9px] rounded-[3px]", item.swatch)}
						/>
						{legendText[item.tone]}
					</li>
				))}
			</ul>
		</ForYouCard>
	);
}
