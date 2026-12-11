import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";

/** The card shape of the For you tab: plans, sessions, the voorman and questions share it. */
export const OVERVIEW_CARD_CLASS =
	"overflow-hidden rounded-[10px] border border-border bg-card";

interface OverviewCardProps {
	/** A heading such as "Running"; with `count` it reads "Running · 2". */
	title?: ReactNode;
	count?: number;
	label?: string;
	className?: string;
	children: ReactNode;
}

/** A white card with an optional heading; the content brings its own spacing. */
export function OverviewCard({
	title,
	count,
	label,
	className,
	children,
}: OverviewCardProps) {
	return (
		<section aria-label={label} className={cn(OVERVIEW_CARD_CLASS, className)}>
			{title !== undefined && (
				<h3 className="m-0 flex min-w-0 items-baseline gap-1 border-border border-b px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
					<span className="min-w-0 truncate">{title}</span>
					{count !== undefined && (
						<span className="shrink-0 tabular-nums">· {count}</span>
					)}
				</h3>
			)}
			{children}
		</section>
	);
}
