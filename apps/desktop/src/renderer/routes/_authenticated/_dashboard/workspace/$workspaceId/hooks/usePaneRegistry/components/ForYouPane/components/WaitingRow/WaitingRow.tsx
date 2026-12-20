import { cn } from "@superset/ui/utils";
import type { KeyboardEventHandler, ReactNode } from "react";
import { LuChevronDown, LuChevronRight } from "react-icons/lu";

interface WaitingRowProps {
	id?: string;
	title: string;
	/** The first line of the text, shown while the row is closed. */
	preview?: string | null;
	/** What the user does here, such as "3 answers". */
	hint?: ReactNode;
	/** The session's tab chip, shown in the head while the row is closed. */
	chip?: ReactNode;
	/** Red dot instead of orange: the session failed. */
	failed?: boolean;
	/** A ring instead of a dot: it cannot be done yet. */
	later?: boolean;
	/** Blue instead of orange: nothing waits for it. */
	tone?: "info";
	open: boolean;
	/** Absent for a row that stays open, such as in a plan. */
	onToggle?: () => void;
	/** Where it comes from: tab, plan, phase and time. */
	meta?: ReactNode;
	/** The quiet action next to `meta`, such as "No longer needed". */
	footAction?: ReactNode;
	label?: string;
	onKeyDown?: KeyboardEventHandler<HTMLElement>;
	children: ReactNode;
}

export function waitingRowHeadId(id: string): string {
	return `${id}-head`;
}

const HEAD =
	"grid min-h-11 w-full items-center gap-x-2.5 gap-y-1 px-4 py-2 text-left";

/** One thing that waits on the user: a head that opens and closes, and the text and controls under it. */
export function WaitingRow({
	id,
	title,
	preview,
	hint,
	chip,
	failed = false,
	later = false,
	tone,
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
					later
						? "border border-muted-foreground"
						: failed
							? "bg-red-600"
							: tone === "info"
								? "bg-sky-500"
								: "bg-orange-500",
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
			className={cn(
				"scroll-mt-4 border-border border-b outline-none last:border-b-0",
				tone === "info"
					? "focus-visible:bg-sky-500/[0.05]"
					: "focus-visible:bg-orange-500/[0.05]",
			)}
		>
			<h3 className="m-0 text-[13px]">
				{onToggle ? (
					<button
						type="button"
						id={id ? waitingRowHeadId(id) : undefined}
						aria-expanded={open}
						aria-controls={open ? bodyId : undefined}
						onClick={onToggle}
						className={cn(
							HEAD,
							"grid-cols-[14px_minmax(0,1fr)_18px] hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset @[640px]:grid-cols-[14px_minmax(0,1fr)_auto_18px]",
						)}
					>
						{inner}
						<span
							aria-hidden
							className="col-start-3 row-start-1 text-muted-foreground @[640px]:col-start-4"
						>
							{open ? (
								<LuChevronDown className="size-4" />
							) : (
								<LuChevronRight className="size-4" />
							)}
						</span>
					</button>
				) : (
					<div
						className={cn(
							HEAD,
							"grid-cols-[14px_minmax(0,1fr)] @[640px]:grid-cols-[14px_minmax(0,1fr)_auto]",
						)}
					>
						{inner}
					</div>
				)}
			</h3>
			{open && (
				<div
					id={bodyId}
					className="flex flex-col gap-3 px-4 pb-3.5 @[640px]:pl-10"
				>
					{children}
					{(meta || footAction) && (
						<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
							<div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
								{meta}
							</div>
							{footAction}
						</div>
					)}
				</div>
			)}
		</article>
	);
}
