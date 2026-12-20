import { Trans } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";

interface AnswerOptionProps {
	/** What the key badge shows: the number that picks it. */
	badge: string;
	label: string;
	/** What happens when it is picked. */
	description?: string | null;
	recommended?: boolean;
	/** Dashed edge: not one of the session's own answers. */
	quiet?: boolean;
	onPick: () => void;
}

/** One answer as a full-width row: its key, its name and what happens when it is picked. */
export function AnswerOption({
	badge,
	label,
	description,
	recommended = false,
	quiet = false,
	onPick,
}: AnswerOptionProps) {
	return (
		<button
			type="button"
			onClick={onPick}
			className={cn(
				"grid min-h-11 w-full grid-cols-[20px_minmax(0,1fr)] items-start gap-2.5 rounded-lg border border-border bg-card px-3 py-2 text-left transition-colors hover:border-foreground/50 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
				quiet && "border-dashed",
			)}
		>
			<span
				aria-hidden
				className="mt-px inline-grid size-5 place-items-center rounded border border-border bg-muted text-[11.5px] tabular-nums text-muted-foreground"
			>
				{badge}
			</span>
			<span className="min-w-0">
				<span className="text-[13.5px] font-semibold">{label}</span>
				{recommended && (
					<span className="ml-2 rounded-full bg-green-600/15 px-1.5 py-px text-[11px] font-medium text-green-800 dark:text-green-300">
						<Trans>Recommended</Trans>
					</span>
				)}
				{description && (
					<span className="mt-0.5 block text-[12.5px] leading-snug text-muted-foreground">
						{description}
					</span>
				)}
			</span>
		</button>
	);
}
