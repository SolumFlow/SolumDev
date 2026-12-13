import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { type ReactNode, useState } from "react";
import type { PlannerRow } from "../../../../utils/plannerOverview";
import { ForYouCard } from "../../../ForYouCard";

const FIRST_ROWS = 8;

interface PlannerQueueProps {
	rows: readonly PlannerRow[];
	/** Red pull requests of one cause: one row instead of one for each. */
	shared?: { count: number; onShow: () => void };
	/** Open phases behind an earlier phase of their own plan. */
	later: number;
	/** Said beside the title, such as the time of an order that may be old. */
	aside: string;
	renderRow: (row: PlannerRow, position: number) => ReactNode;
	/** What needs the user before it moves, under the queue. */
	children?: ReactNode;
}

/** What comes next, numbered in the planner's order, with one sentence why. */
export function PlannerQueue({
	rows,
	shared,
	later,
	aside,
	renderRow,
	children,
}: PlannerQueueProps) {
	const { t } = useLingui();
	const [all, setAll] = useState(false);
	const offset = shared ? 1 : 0;
	const count = rows.length + offset;
	const shown = all ? rows : rows.slice(0, FIRST_ROWS - offset);
	const hidden = rows.length - shown.length;
	const sharedCount = shared?.count ?? 0;
	return (
		<ForYouCard
			title={t({ message: `Next · ${count}` })}
			lead="info"
			aside={<span className="text-xs text-muted-foreground">{aside}</span>}
		>
			{count === 0 ? (
				<div className="bg-muted/40 px-4 py-3">
					<p className="m-0 font-semibold">
						{t({ message: "Nothing is ready." })}
					</p>
					<p className="m-0 mt-0.5 text-muted-foreground">
						{t({
							message:
								"Every open phase runs already or waits on you. A new phase of a plan shows up here.",
						})}
					</p>
				</div>
			) : (
				<div>
					{shared && (
						<div className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-3 border-b border-border px-4 py-3">
							<span className="flex size-7 items-center justify-center rounded-lg bg-muted text-xs font-bold tabular-nums text-muted-foreground">
								1
							</span>
							<div className="min-w-0">
								<p className="m-0 text-[13.5px] font-semibold">
									{t({
										message: `${sharedCount} red pull requests wait for one repair`,
									})}
								</p>
								<p className="m-0 mt-1.5">
									{t({
										message:
											"They fail on the same step, so the planner queues no repair for each of them.",
									})}
								</p>
							</div>
							<Button size="xs" variant="outline" onClick={shared.onShow}>
								{t({ message: `Show the ${sharedCount}` })}
							</Button>
						</div>
					)}
					{shown.map((row, index) => renderRow(row, index + 1 + offset))}
				</div>
			)}
			{(hidden > 0 || all || later > 0) && count > 0 && (
				<div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/40 px-4 py-2.5 text-muted-foreground">
					<span>
						{later > 0 &&
							t({
								message: plural(later, {
									one: "# later phase of these plans comes up after them.",
									other: "# later phases of these plans come up after them.",
								}),
							})}
					</span>
					{(hidden > 0 || all) && (
						<Button
							size="sm"
							variant="ghost"
							className="h-6 px-2 text-xs text-muted-foreground"
							aria-expanded={all}
							onClick={() => setAll(!all)}
						>
							{all
								? t({ message: "Show fewer" })
								: t({ message: `Show all ${count}` })}
						</Button>
					)}
				</div>
			)}
			{children}
		</ForYouCard>
	);
}
