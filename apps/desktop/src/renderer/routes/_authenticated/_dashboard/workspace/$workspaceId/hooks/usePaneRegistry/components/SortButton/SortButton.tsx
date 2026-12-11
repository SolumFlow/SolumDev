import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";
import { LuArrowDown, LuArrowUp, LuArrowUpDown } from "react-icons/lu";
import type { SortDirection } from "../../../../types";

interface SortButtonProps {
	/** The direction when this column sorts, else undefined. */
	direction: SortDirection | undefined;
	onClick: () => void;
	className?: string;
	children: ReactNode;
}

/** A column heading that sorts; the arrow shows how. */
export function SortButton({
	direction,
	onClick,
	className,
	children,
}: SortButtonProps) {
	const { t } = useLingui();
	const Icon =
		direction === "asc"
			? LuArrowUp
			: direction === "desc"
				? LuArrowDown
				: LuArrowUpDown;
	return (
		<button
			type="button"
			onClick={onClick}
			title={t({ message: "Sort" })}
			className={cn(
				"group inline-flex items-center gap-1 rounded-sm text-left font-semibold hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
				direction && "text-foreground",
				className,
			)}
		>
			{children}
			<Icon
				aria-hidden
				className={cn(
					"size-3 shrink-0",
					!direction &&
						"opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60",
				)}
			/>
		</button>
	);
}
