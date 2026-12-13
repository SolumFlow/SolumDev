import { cn } from "@superset/ui/utils";
import type { KeyboardEventHandler, ReactNode } from "react";
import { HelpTip } from "../HelpTip";

interface WaitingRowProps {
	id?: string;
	title: ReactNode;
	/** The explanation behind the question mark. */
	why?: string | null;
	/** Red dot instead of orange: the session failed. */
	failed?: boolean;
	/** Buttons on the right; they wrap below the text in a narrow pane. */
	side?: ReactNode;
	/** The line under the title: tab, plan, phase and time. */
	meta: ReactNode;
	/** A full-width row under the title, such as a key field. */
	below?: ReactNode;
	label?: string;
	onKeyDown?: KeyboardEventHandler<HTMLElement>;
}

/** One thing that waits on the user: the title, its buttons and where it comes from. */
export function WaitingRow({
	id,
	title,
	why,
	failed = false,
	side,
	meta,
	below,
	label,
	onKeyDown,
}: WaitingRowProps) {
	return (
		<article
			id={id}
			aria-label={label}
			tabIndex={id ? -1 : undefined}
			onKeyDown={onKeyDown}
			className="grid scroll-mt-4 grid-cols-1 items-center gap-x-4 gap-y-1.5 border-border border-b px-4 py-3 outline-none last:border-b-0 focus-visible:bg-orange-500/[0.05] @[640px]:grid-cols-[minmax(0,1fr)_auto]"
		>
			<h3 className="m-0 flex min-w-0 items-center gap-2 text-sm font-semibold leading-snug">
				<span
					aria-hidden
					className={cn(
						"size-2 shrink-0 rounded-full",
						failed ? "bg-red-600" : "bg-orange-500",
					)}
				/>
				<span className="min-w-0 [text-wrap:pretty]">{title}</span>
				{why && <HelpTip text={why} />}
			</h3>
			{side && (
				<div className="flex flex-wrap items-center gap-2 @[640px]:col-start-2 @[640px]:row-span-2 @[640px]:row-start-1 @[640px]:justify-end">
					{side}
				</div>
			)}
			<div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
				{meta}
			</div>
			{below && <div className="@[640px]:col-span-2">{below}</div>}
		</article>
	);
}
