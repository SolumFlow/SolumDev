import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";
import { TabCount } from "../../../ForYouTabs/components/TabCount";

interface WaitingFilterProps {
	showing: "waiting" | "proposals";
	waitingCount: number;
	proposalCount: number;
	onShow: (showing: "waiting" | "proposals") => void;
}

/** Switches between what waits on the user and the proposals, which wait for nobody. */
export function WaitingFilter({
	showing,
	waitingCount,
	proposalCount,
	onShow,
}: WaitingFilterProps) {
	const { t } = useLingui();
	const button = (
		value: WaitingFilterProps["showing"],
		label: ReactNode,
		count: number,
	) => (
		<button
			type="button"
			aria-pressed={showing === value}
			onClick={() => onShow(value)}
			className={cn(
				"inline-flex h-[30px] items-center gap-1.5 whitespace-nowrap rounded-[7px] px-3 text-[13px] font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
				showing === value && "bg-card text-foreground shadow-sm",
			)}
		>
			{label}
			<TabCount value={count} />
		</button>
	);
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset would add a form group to a view without a form
		<div
			role="group"
			aria-label={t({ message: "What you see" })}
			className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-[10px] bg-border/70 p-1"
		>
			{button("waiting", <Trans>Waiting on you</Trans>, waitingCount)}
			{button("proposals", <Trans>Proposals</Trans>, proposalCount)}
		</div>
	);
}
