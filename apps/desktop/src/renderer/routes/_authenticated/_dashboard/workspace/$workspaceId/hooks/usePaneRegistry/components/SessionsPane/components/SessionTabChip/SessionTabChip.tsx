import type { TabColor } from "@superset/shared/tab-colors";
import { WaveSpinner } from "@superset/ui/atoms/WaveSpinner";
import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";

/** How a session's terminal tab looks: its colour and emoji, or closed when no tab holds it. */
export interface TabLook {
	color?: TabColor;
	emoji?: string;
	closed: boolean;
}

const FILL: Record<TabColor, string> = {
	red: "bg-red-500/20",
	orange: "bg-orange-500/20",
	yellow: "bg-yellow-500/20",
	green: "bg-green-500/20",
	teal: "bg-teal-500/20",
	blue: "bg-blue-500/20",
	purple: "bg-purple-500/20",
	pink: "bg-pink-500/20",
};

interface SessionTabChipProps {
	name: ReactNode;
	look: TabLook | null;
	/** The session's agent works now. */
	working?: boolean;
	/** As a choice: a button that shows whether it is chosen. */
	onSelect?: () => void;
	selected?: boolean;
	disabled?: boolean;
	className?: string;
}

/** A session as its terminal tab looks, so it is the same chip everywhere. */
export function SessionTabChip({
	name,
	look,
	working = false,
	onSelect,
	selected = false,
	disabled = false,
	className,
}: SessionTabChipProps) {
	const classes = cn(
		"inline-flex max-w-56 min-w-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11.5px] leading-tight",
		look?.color ? FILL[look.color] : "bg-muted/60",
		look?.closed
			? "border-dashed border-muted-foreground/50 text-muted-foreground"
			: "border-transparent",
		onSelect &&
			"cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
		selected && "border-foreground ring-1 ring-foreground",
		className,
	);
	const body = (
		<>
			{look?.emoji && <span aria-hidden>{look.emoji}</span>}
			<span className="truncate">{name}</span>
			{working && <WaveSpinner size="compact" />}
		</>
	);
	if (!onSelect) return <span className={classes}>{body}</span>;
	return (
		<button
			type="button"
			onClick={onSelect}
			disabled={disabled}
			aria-pressed={selected}
			className={classes}
		>
			{body}
		</button>
	);
}
