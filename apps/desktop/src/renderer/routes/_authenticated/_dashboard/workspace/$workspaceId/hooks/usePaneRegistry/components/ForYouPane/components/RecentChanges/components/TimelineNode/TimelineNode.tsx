import { WaveSpinner } from "@superset/ui/atoms/WaveSpinner";
import { cn } from "@superset/ui/utils";
import { LuCheck, LuGitMerge, LuX } from "react-icons/lu";
import type { SessionTone } from "../../../../../SessionsPane/utils/sessionTone";

const NODE_CLASS: Partial<Record<SessionTone, string>> = {
	you: "border-orange-500 bg-orange-500/10",
	ok: "border-green-600 bg-green-600/10 text-green-700 dark:text-green-400",
	bad: "border-red-600 bg-red-600/10 text-red-600 dark:text-red-400",
	info: "border-sky-500 bg-sky-500/10 text-sky-700 dark:text-sky-400",
	busy: "border-yellow-500 bg-yellow-400/15",
	paused:
		"border-violet-500 bg-violet-500/10 text-violet-700 dark:text-violet-300",
};

function Glyph({ tone }: { tone: SessionTone | undefined }) {
	switch (tone) {
		case "you":
			return <span className="size-[7px] rounded-full bg-orange-500" />;
		case "ok":
			return <LuCheck className="size-3" />;
		case "bad":
			return <LuX className="size-3" />;
		case "busy":
			return <WaveSpinner size="compact" />;
		case "paused":
			return <LuGitMerge className="size-3" />;
		case "info":
			return (
				<span className="size-[9px] rounded-full border-[1.5px] border-current" />
			);
		default:
			return (
				<span className="size-[7px] rounded-full bg-muted-foreground/50" />
			);
	}
}

/** The round knob on the line of the timeline, tinted by the kind of change. */
export function TimelineNode({ tone }: { tone: SessionTone | undefined }) {
	return (
		<span
			aria-hidden
			className={cn(
				"relative z-[1] flex size-6 items-center justify-center rounded-full border-[1.5px] bg-card",
				(tone && NODE_CLASS[tone]) ??
					"border-dashed border-border text-muted-foreground",
			)}
		>
			<Glyph tone={tone} />
		</span>
	);
}
