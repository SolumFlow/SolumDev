import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";

interface PlannerConditionBannerProps {
	/** Red stops the eye: the planner or its data cannot be relied on. */
	tone: "warn" | "stop";
	title: ReactNode;
	children?: ReactNode;
	/** The one thing the user can do about it. */
	action?: ReactNode;
}

/** The one reason the lists below are less than certain, with what to do about it. */
export function PlannerConditionBanner({
	tone,
	title,
	children,
	action,
}: PlannerConditionBannerProps) {
	return (
		<div
			role={tone === "stop" ? "alert" : "status"}
			className={cn(
				"flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-4 py-3",
				tone === "stop"
					? "border-red-600/40 bg-red-600/[0.07]"
					: "border-orange-500/40 bg-orange-500/[0.08]",
			)}
		>
			<div className="min-w-0 flex-1 basis-72">
				<p
					className={cn(
						"m-0 font-semibold [overflow-wrap:anywhere]",
						tone === "stop"
							? "text-red-700 dark:text-red-400"
							: "text-orange-800 dark:text-orange-300",
					)}
				>
					{title}
				</p>
				{children && (
					<p className="m-0 mt-0.5 text-muted-foreground [overflow-wrap:anywhere]">
						{children}
					</p>
				)}
			</div>
			{action}
		</div>
	);
}
