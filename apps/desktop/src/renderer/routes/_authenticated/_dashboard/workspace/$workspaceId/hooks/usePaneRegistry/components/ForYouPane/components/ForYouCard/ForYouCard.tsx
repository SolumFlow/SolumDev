import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";

export type ForYouCardLead =
	| "you"
	| "info"
	| "busy"
	| "paused"
	| "ok"
	| "bad"
	| "mute";

const LEAD_DOT: Record<ForYouCardLead, string> = {
	you: "bg-orange-500",
	info: "bg-sky-500",
	busy: "bg-yellow-500",
	paused: "bg-violet-500",
	ok: "bg-green-600",
	bad: "bg-red-600",
	mute: "bg-muted-foreground/50",
};

interface ForYouCardProps {
	/** The small capitals title; absent for a card without a header. */
	title?: ReactNode;
	/** A coloured dot before the title. */
	lead?: ForYouCardLead;
	/** Right side of the header, such as a toggle. */
	aside?: ReactNode;
	/** Orange edge and header: something waits on the user. Blue: a proposal to decide on. */
	tone?: "you" | "info";
	id?: string;
	className?: string;
	children: ReactNode;
}

/** One white card with an optional small-capitals header, as every block of For you. */
export function ForYouCard({
	title,
	lead,
	aside,
	tone,
	id,
	className,
	children,
}: ForYouCardProps) {
	return (
		<section
			id={id}
			className={cn(
				"overflow-visible rounded-xl border bg-card shadow-sm",
				tone === "you" ? "border-orange-500/35" : "border-border",
				className,
			)}
		>
			{title !== undefined && (
				<header
					className={cn(
						"flex min-h-10 items-center gap-2 rounded-t-xl border-b border-border px-4 text-[11.5px] font-semibold uppercase tracking-[0.06em]",
						tone === "you" &&
							"bg-orange-500/[0.08] text-orange-700 dark:text-orange-400",
						tone === "info" &&
							"bg-sky-500/[0.08] text-sky-700 dark:text-sky-400",
						!tone && "text-muted-foreground",
					)}
				>
					{lead && (
						<span
							aria-hidden
							className={cn("size-2 shrink-0 rounded-full", LEAD_DOT[lead])}
						/>
					)}
					<h2 className="m-0 min-w-0 truncate text-[11.5px] font-semibold">
						{title}
					</h2>
					{aside && (
						<div className="ml-auto flex items-center gap-2 font-medium normal-case tracking-normal">
							{aside}
						</div>
					)}
				</header>
			)}
			{children}
		</section>
	);
}
