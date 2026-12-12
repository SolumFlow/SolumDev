import { cn } from "@superset/ui/utils";

/** Fixed meaning per colour, so a status reads the same in every cell. */
export type SessionTone =
	| "you"
	| "bad"
	| "info"
	| "go"
	| "busy"
	| "paused"
	| "ok"
	| "mute";

const TONE_CLASSES: Record<SessionTone, string> = {
	you: "border-orange-500/50 bg-orange-500/10 text-orange-700 dark:text-orange-400",
	bad: "border-destructive/40 bg-destructive/10 text-destructive",
	info: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400",
	go: "border-primary/40 bg-primary/10 text-primary",
	busy: "border-yellow-500/60 bg-yellow-400/15 text-yellow-800 dark:border-yellow-300/50 dark:text-yellow-300",
	paused:
		"border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300",
	ok: "border-green-600/40 bg-green-600/10 text-green-700 dark:text-green-400",
	mute: "border-border text-muted-foreground",
};

export function toneChipClass(tone: SessionTone, className?: string): string {
	return cn(
		"inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-md border px-2 text-[11.5px] font-medium leading-5 tabular-nums",
		TONE_CLASSES[tone],
		className,
	);
}

export function toneTextClass(tone: SessionTone): string {
	return TONE_CLASSES[tone]
		.split(" ")
		.filter((name) => name.includes("text-"))
		.join(" ");
}
