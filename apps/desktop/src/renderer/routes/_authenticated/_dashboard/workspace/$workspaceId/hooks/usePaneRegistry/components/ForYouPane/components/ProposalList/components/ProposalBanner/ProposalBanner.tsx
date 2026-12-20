import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";

const TONE = {
	info: "border-sky-500/40 bg-sky-500/10",
	warn: "border-amber-500/40 bg-amber-500/10",
};

interface ProposalBannerProps {
	tone: keyof typeof TONE;
	/** Something the user can do about it. */
	action?: ReactNode;
	children: ReactNode;
}

/** One line above the proposals about the list or about a choice. */
export function ProposalBanner({
	tone,
	action,
	children,
}: ProposalBannerProps) {
	return (
		<output
			className={cn(
				"flex flex-wrap items-center gap-x-3.5 gap-y-2 rounded-[10px] border px-3.5 py-2.5 text-[13px]",
				TONE[tone],
			)}
		>
			<span className="min-w-0 flex-[1_1_220px] [text-wrap:pretty]">
				{children}
			</span>
			{action}
		</output>
	);
}
