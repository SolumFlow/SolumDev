import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";
import { LuChevronDown, LuChevronRight } from "react-icons/lu";
import { ToneChip } from "../../../ToneChip";

interface PlannerQueueRowProps {
	/** The place in the queue; a row that does not come up by itself has none. */
	position?: number;
	title: string;
	/** The phase and its plan, in words. */
	where: string;
	onOpenPlan?: () => void;
	/** Why the row stands here, in one sentence. */
	why?: string | null;
	prioritized?: boolean;
	/** What the planner could not check before it offered the row. */
	caution?: string | null;
	/** The one thing the user can do on this row, or a chip that says what it waits for. */
	action?: ReactNode;
	open: boolean;
	onToggle: () => void;
	toggleLabel: string;
	/** The explanation, shown when the row is open. */
	children: ReactNode;
}

/** One phase the planner placed: where it stands, why, the one action, and its explanation on demand. */
export function PlannerQueueRow({
	position,
	title,
	where,
	onOpenPlan,
	why,
	prioritized = false,
	caution = null,
	action,
	open,
	onToggle,
	toggleLabel,
	children,
}: PlannerQueueRowProps) {
	const { t } = useLingui();
	return (
		<div className="border-b border-border last:border-b-0">
			<div
				className={cn(
					"grid grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-3 px-4 py-3 transition-colors duration-100 hover:bg-accent/40",
					open && "bg-muted/50",
				)}
			>
				<span
					aria-hidden
					className={cn(
						"flex size-7 items-center justify-center rounded-lg text-xs font-bold tabular-nums",
						position === undefined
							? "border border-dashed border-border text-muted-foreground/60"
							: "bg-muted text-muted-foreground",
					)}
				>
					{position ?? "–"}
				</span>
				<div className="min-w-0">
					{position !== undefined && (
						<span className="sr-only">
							{t({ message: `Position ${position}` })}
						</span>
					)}
					{onOpenPlan ? (
						<button
							type="button"
							onClick={onOpenPlan}
							className="block max-w-full truncate rounded-sm text-left text-[13.5px] font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
						>
							{title}
						</button>
					) : (
						<span className="block truncate text-[13.5px] font-semibold">
							{title}
						</span>
					)}
					<span className="block truncate text-xs text-muted-foreground">
						{where}
					</span>
					{(why || prioritized) && (
						<div className="mt-1.5 flex flex-wrap items-center gap-[7px]">
							{why && (
								<span className="min-w-0 [overflow-wrap:anywhere]">{why}</span>
							)}
							{prioritized && (
								<ToneChip tone="info" dot={false}>
									{t({ message: "priority from you" })}
								</ToneChip>
							)}
						</div>
					)}
					{caution && (
						<span className="mt-1 block text-xs text-orange-800 [overflow-wrap:anywhere] dark:text-orange-300">
							{caution}
						</span>
					)}
				</div>
				<div className="flex flex-wrap items-center justify-end gap-1.5">
					{action}
					<Button
						size="icon"
						variant="ghost"
						className="size-7 text-muted-foreground"
						aria-expanded={open}
						aria-label={toggleLabel}
						onClick={onToggle}
					>
						{open ? <LuChevronDown /> : <LuChevronRight />}
					</Button>
				</div>
			</div>
			{open && (
				<div className="border-t border-border bg-muted/30">{children}</div>
			)}
		</div>
	);
}
