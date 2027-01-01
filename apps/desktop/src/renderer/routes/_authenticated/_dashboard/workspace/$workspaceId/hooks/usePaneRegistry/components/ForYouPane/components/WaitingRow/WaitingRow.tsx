import { cn } from "@superset/ui/utils";
import type { KeyboardEventHandler, ReactNode } from "react";
import { LuChevronDown, LuChevronRight } from "react-icons/lu";

interface WaitingRowProps {
	id?: string;
	title: string;
	/** The first line of the text, shown while the row is closed. */
	preview?: string | null;
	/** What matters before anything else, such as a due date. */
	badge?: ReactNode;
	/** The last words of the head, such as how long ago it came in. */
	hint?: ReactNode;
	/** The session's tab chip, shown in the head while the row is closed. */
	chip?: ReactNode;
	/** The dot: orange for something to do now, a ring for what can wait. */
	tone?: WaitingRowTone;
	/** A button in the head of the closed row, for what comes before opening it. */
	quickAction?: ReactNode;
	open: boolean;
	/** Absent for a row that does not open or close, such as in a plan. */
	onToggle?: () => void;
	/** Where it comes from: tab, plan, phase and time. */
	meta?: ReactNode;
	/** The quiet action next to `meta`, such as "No longer needed". */
	footAction?: ReactNode;
	label?: string;
	onKeyDown?: KeyboardEventHandler<HTMLElement>;
	children?: ReactNode;
}

/** How a row stands in a list: open or closed, and the session chip of its closed head. */
export interface WaitingRowControl {
	open: boolean;
	onToggle: () => void;
	chip: ReactNode;
}

export type WaitingRowTone = "now" | "failed" | "later" | "done";

const DOT: Record<WaitingRowTone, string> = {
	now: "bg-orange-500",
	failed: "bg-red-600",
	later: "border border-muted-foreground",
	done: "bg-green-600",
};

export function waitingRowHeadId(id: string): string {
	return `${id}-head`;
}

const HEAD =
	"grid min-h-11 min-w-0 flex-1 grid-cols-[14px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1 py-2 pl-4 text-left @[640px]:grid-cols-[14px_minmax(0,1fr)_auto]";

/** One thing that waits on the user: a head that opens and closes, and the text and controls under it. */
export function WaitingRow({
	id,
	title,
	preview,
	badge,
	hint,
	chip,
	tone = "now",
	quickAction,
	open,
	onToggle,
	meta,
	footAction,
	label,
	onKeyDown,
	children,
}: WaitingRowProps) {
	const bodyId = id ? `${id}-body` : undefined;
	const inner = (
		<>
			<span
				aria-hidden
				className={cn(
					"size-2 shrink-0 justify-self-center rounded-full",
					DOT[tone],
				)}
			/>
			<span className="min-w-0">
				<span
					className={cn(
						"block font-semibold leading-snug [text-wrap:pretty]",
						open ? "text-[14.5px]" : "text-[13.5px]",
					)}
				>
					{title}
				</span>
				{!open && preview && (
					<span className="mt-0.5 block truncate text-[12.5px] font-normal text-muted-foreground">
						{preview}
					</span>
				)}
			</span>
			<span className="col-start-2 row-start-2 flex min-w-0 flex-wrap items-center gap-2 text-xs font-normal text-muted-foreground @[640px]:col-start-3 @[640px]:row-start-1 @[640px]:flex-nowrap @[640px]:whitespace-nowrap">
				{badge}
				{!open && chip}
				{hint}
			</span>
		</>
	);
	return (
		<article
			id={id}
			aria-label={label}
			tabIndex={id ? -1 : undefined}
			onKeyDown={onKeyDown}
			onFocus={(event) => {
				if (event.target === event.currentTarget && !open) onToggle?.();
			}}
			className="scroll-mt-4 border-border border-b outline-none last:border-b-0 focus-visible:bg-orange-500/[0.05]"
		>
			<h3
				className={cn(
					"relative m-0 flex items-center gap-2 pr-4 text-[13px]",
					onToggle && "hover:bg-accent/50",
				)}
			>
				{onToggle ? (
					<button
						type="button"
						id={id ? waitingRowHeadId(id) : undefined}
						aria-expanded={open}
						aria-controls={open ? bodyId : undefined}
						onClick={onToggle}
						className={cn(
							HEAD,
							"after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset",
						)}
					>
						{inner}
					</button>
				) : (
					<div className={HEAD}>{inner}</div>
				)}
				{!open && quickAction && (
					<span className="relative z-10 shrink-0">{quickAction}</span>
				)}
				{onToggle && (
					<span aria-hidden className="shrink-0 text-muted-foreground">
						{open ? (
							<LuChevronDown className="size-4" />
						) : (
							<LuChevronRight className="size-4" />
						)}
					</span>
				)}
			</h3>
			{open && (
				<div
					id={bodyId}
					className="flex flex-col gap-3 px-4 pb-3.5 @[640px]:pl-10"
				>
					{children}
					<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
						<div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
							{meta}
						</div>
						{footAction}
					</div>
				</div>
			)}
		</article>
	);
}
