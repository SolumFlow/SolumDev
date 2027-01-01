import { cn } from "@superset/ui/utils";

interface TabCountProps {
	value: number;
	/** These wait on the user, so a count above zero stands out. */
	waiting?: boolean;
}

/** The round number beside a tab label. */
export function TabCount({ value, waiting = false }: TabCountProps) {
	return (
		<span
			className={cn(
				"inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums",
				waiting && value > 0
					? "bg-orange-500/20 text-orange-800 dark:text-orange-300"
					: "bg-border text-muted-foreground",
			)}
		>
			{value}
		</span>
	);
}
