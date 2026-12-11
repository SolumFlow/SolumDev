import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";

interface PlanGroupProps {
	plan: string | null;
	count: number;
	children: ReactNode;
}

export function PlanGroup({ plan, count, children }: PlanGroupProps) {
	const { t } = useLingui();
	return (
		<section
			aria-label={plan ?? t({ message: "Sessions without a plan" })}
			className="flex flex-col gap-1.5"
		>
			<h2 className="m-0 flex min-w-0 items-baseline gap-2 px-1 text-xs font-semibold">
				<span className="truncate">
					{plan ?? (
						<span className="text-muted-foreground">
							<Trans>Without a plan</Trans>
						</span>
					)}
				</span>
				<span className="shrink-0 font-normal text-muted-foreground">
					{t({
						message: plural(count, { one: "# session", other: "# sessions" }),
					})}
				</span>
			</h2>
			{children}
		</section>
	);
}
