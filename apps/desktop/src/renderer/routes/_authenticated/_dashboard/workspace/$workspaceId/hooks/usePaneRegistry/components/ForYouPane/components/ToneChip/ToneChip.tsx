import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";
import {
	type SessionTone,
	toneChipClass,
} from "../../../SessionsPane/utils/sessionTone";

interface ToneChipProps {
	tone: SessionTone;
	/** A dashed edge: nothing happens here. */
	dashed?: boolean;
	/** The small dot before the text. */
	dot?: boolean;
	/** Long text continues on the next line instead of ending in an ellipsis. */
	wrap?: boolean;
	className?: string;
	children: ReactNode;
}

/** A status chip with a dot in its own tone, as the header and the voorman strip show them. */
export function ToneChip({
	tone,
	dashed = false,
	dot = true,
	wrap = false,
	className,
	children,
}: ToneChipProps) {
	return (
		<span
			className={toneChipClass(
				tone,
				cn(
					"h-[22px] rounded-[7px] font-medium",
					dashed && "border-dashed",
					className,
				),
			)}
		>
			{dot && (
				<span
					aria-hidden
					className="size-1.5 shrink-0 rounded-full bg-current"
				/>
			)}
			<span className={wrap ? "min-w-0 [overflow-wrap:anywhere]" : "truncate"}>
				{children}
			</span>
		</span>
	);
}
