import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { OverviewCard } from "../../../OverviewCard";

interface PlanGroupProps {
	plan: string | null;
	count: number;
	children: ReactNode;
}

export function PlanGroup({ plan, count, children }: PlanGroupProps) {
	const { t } = useLingui();
	return (
		<OverviewCard
			label={plan ?? t({ message: "Sessions without a plan" })}
			title={
				<span className="flex min-w-0 items-baseline gap-2 normal-case tracking-normal">
					<span className="truncate text-xs text-foreground">
						{plan ?? (
							<span className="text-muted-foreground">
								<Trans>Without a plan</Trans>
							</span>
						)}
					</span>
					<span className="shrink-0 text-xs font-normal">
						{t({
							message: plural(count, { one: "# session", other: "# sessions" }),
						})}
					</span>
				</span>
			}
		>
			{children}
		</OverviewCard>
	);
}
