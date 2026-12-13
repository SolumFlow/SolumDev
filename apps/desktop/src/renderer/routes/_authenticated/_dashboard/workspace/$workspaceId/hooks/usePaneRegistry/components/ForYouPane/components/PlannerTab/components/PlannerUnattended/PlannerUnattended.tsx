import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { type ReactNode, useState } from "react";
import { usePlannerReasonText } from "../../../../hooks/usePlannerReasonText";
import type {
	PlannerOverviewLists,
	PlannerRow,
} from "../../../../utils/plannerOverview";

const FIRST_ROWS = 3;

interface PlannerUnattendedProps {
	groups: PlannerOverviewLists["unattended"];
	renderRow: (row: PlannerRow) => ReactNode;
}

/** What does not come up by itself: one group per reason, with what the user can do about it. */
export function PlannerUnattended({
	groups,
	renderRow,
}: PlannerUnattendedProps) {
	const { t } = useLingui();
	const words = usePlannerReasonText();
	const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
	const total = groups.reduce((sum, group) => sum + group.rows.length, 0);
	if (total === 0) return null;
	return (
		<section
			aria-labelledby="planner-unattended-heading"
			className="border-t border-border"
		>
			<h3
				id="planner-unattended-heading"
				className="m-0 px-4 pt-3 pb-1.5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground"
			>
				{t({ message: `Does not come up by itself · ${total}` })}
			</h3>
			{groups.map((group) => {
				const first = group.rows[0];
				if (!first) return null;
				const count = group.rows.length;
				const all = opened.has(group.code);
				const shown = all ? group.rows : group.rows.slice(0, FIRST_ROWS);
				const noSession = group.code === "no-session";
				const todo = noSession
					? t({ message: "Continue it, or correct its status in the project" })
					: words.advice(first.phase);
				return (
					<div
						key={group.code}
						className="border-t border-border first:border-t-0"
					>
						<div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 bg-muted/40 px-4 py-2">
							<span className="font-semibold">
								{noSession
									? t({
											message:
												"The project says it runs, but no session is on it",
										})
									: words.group(first.phase.reason)}
							</span>
							<span className="tabular-nums text-muted-foreground">
								{count}
							</span>
							{todo && (
								<span className="ml-auto text-muted-foreground">
									{t({ message: `What you can do: ${todo}` })}
								</span>
							)}
						</div>
						{shown.map((row) => renderRow(row))}
						{count > FIRST_ROWS && (
							<div className="flex justify-end border-t border-border px-4 py-1.5">
								<Button
									size="sm"
									variant="ghost"
									className="h-6 px-2 text-xs text-muted-foreground"
									aria-expanded={all}
									onClick={() => {
										const next = new Set(opened);
										if (all) next.delete(group.code);
										else next.add(group.code);
										setOpened(next);
									}}
								>
									{all
										? t({ message: "Show fewer" })
										: t({ message: `Show all ${count}` })}
								</Button>
							</div>
						)}
					</div>
				);
			})}
		</section>
	);
}
