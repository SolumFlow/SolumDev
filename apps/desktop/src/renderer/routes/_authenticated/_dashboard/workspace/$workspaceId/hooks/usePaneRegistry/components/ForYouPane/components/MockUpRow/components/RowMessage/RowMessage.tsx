import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";

const TONE = {
	info: "border-border bg-muted/50",
	warning:
		"border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200",
	problem: "border-destructive/40 bg-destructive/5",
};

interface RowMessageProps {
	tone: keyof typeof TONE;
	action?: ReactNode;
	children: ReactNode;
}

/** What is out of the ordinary about a row, above its text. */
export function RowMessage({ tone, action, children }: RowMessageProps) {
	return (
		<output
			className={cn(
				"flex max-w-[76ch] flex-wrap items-center gap-2.5 rounded-lg border px-3 py-2 text-[12.5px] leading-snug",
				TONE[tone],
			)}
		>
			<span className="min-w-0 flex-1 break-words">{children}</span>
			{action}
		</output>
	);
}
