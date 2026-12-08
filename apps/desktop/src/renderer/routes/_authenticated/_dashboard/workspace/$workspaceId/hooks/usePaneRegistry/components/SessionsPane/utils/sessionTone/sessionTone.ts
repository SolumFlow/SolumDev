import { cn } from "@superset/ui/utils";

/** Fixed meaning per colour, so a status reads the same in every cell. */
export type SessionTone = "you" | "bad" | "info" | "go" | "ok" | "mute";

const TONE_CLASSES: Record<SessionTone, string> = {
	you: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400",
	bad: "border-destructive/40 bg-destructive/10 text-destructive",
	info: "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400",
	go: "border-primary/40 bg-primary/10 text-primary",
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
