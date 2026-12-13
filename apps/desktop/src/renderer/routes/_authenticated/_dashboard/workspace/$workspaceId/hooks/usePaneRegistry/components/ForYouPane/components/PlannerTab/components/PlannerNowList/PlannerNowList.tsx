import { useLingui } from "@lingui/react/macro";
import { formatList } from "@superset/i18n/format";
import { useState } from "react";
import type { TabLook } from "../../../../../SessionsPane/components/SessionTabChip";
import type { SessionActions } from "../../../../../SessionsPane/hooks/useSessionActions";
import type { SessionRow } from "../../../../../SessionsPane/utils/deriveSessionRows";
import { usePhaseMoveText } from "../../../../hooks/usePhaseMoveText";
import type { PlannerBoardData } from "../../../../hooks/usePlannerBoard";
import type { PlannerNowItem } from "../../../../utils/plannerOverview";
import { ForYouCard } from "../../../ForYouCard";
import { HelpTip } from "../../../HelpTip";
import { PhaseMoveRow } from "../../../PhaseMoveRow";

interface PlannerNowListProps {
	items: readonly PlannerNowItem[];
	/** The planner's places; null while it is off or has not finished a round. */
	rounds: PlannerBoardData["rounds"] | null;
	/** What stands below this card, so an empty list can point at it. */
	below: "off" | "held" | "can-start" | "cannot-start";
	now: number;
	actions: SessionActions;
	lookOf: (row: SessionRow) => TabLook | null;
	onOpenPlan: (planKey: string) => void;
	onShowChecks: () => void;
}

/** Sessions that work, checks that run or wait, and what is ready to merge: straight from the sessions and the checks. */
export function PlannerNowList({
	items,
	rounds,
	below,
	now,
	actions,
	lookOf,
	onOpenPlan,
	onShowChecks,
}: PlannerNowListProps) {
	const { t } = useLingui();
	const labels = usePhaseMoveText();
	const [open, setOpen] = useState<string | null>(null);
	const count = items.length;
	const slots = rounds?.slots ?? null;
	const capacity = rounds?.capacity ?? null;
	const used = slots?.used ?? 0;
	const most = slots?.most ?? 0;
	const percent = capacity?.percent ?? 0;
	return (
		<ForYouCard
			title={t({ message: `Running now · ${count}` })}
			lead={count > 0 ? "busy" : "mute"}
			aside={
				slots && (
					<span className="inline-flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
						{t({ message: `${used} of ${most} places taken` })}
						<HelpTip
							text={
								!capacity || capacity.unknown
									? t({
											message: `The weekly use of Claude is not known, so the planner counts with ${most} places.`,
										})
									: t({
											message: `At ${percent}% weekly use of Claude, ${most} sessions may build or repair at the same time.`,
										})
							}
						/>
					</span>
				)
			}
		>
			{count === 0 ? (
				<div className="bg-muted/40 px-4 py-3">
					<p className="m-0 font-semibold">
						{t({ message: "Nothing runs now." })}
					</p>
					<p className="m-0 mt-0.5 text-muted-foreground">
						{below === "off"
							? t({ message: "No session works and no check runs." })
							: below === "held"
								? t({
										message:
											"No session works, and no row offers a start now. The notice above says why.",
									})
								: below === "can-start"
									? t({
											message:
												"No session works and no check runs. Below is what can start first.",
										})
									: t({
											message:
												"No session works, and nothing can start now either. Below is why.",
										})}
					</p>
				</div>
			) : (
				items.map(({ entry, item, also }) => {
					const key = `${entry.model.plan.key}#${item.phase.n}`;
					const plan = entry.model.plan.title;
					const others = formatList(
						also.map((n) => String(n)),
						{ type: "conjunction", style: "short" },
					);
					return (
						<PhaseMoveRow
							key={key}
							item={item}
							label={labels[item.move.kind]}
							now={now}
							open={open === key}
							onToggle={() => setOpen(open === key ? null : key)}
							actions={actions}
							lookOf={lookOf}
							onShowQueue={onShowChecks}
							plan={{
								title:
									also.length > 1
										? t({ message: `${plan} · also phases ${others}` })
										: also.length === 1
											? t({ message: `${plan} · also phase ${others}` })
											: plan,
								onOpen: () => onOpenPlan(entry.model.plan.key),
							}}
						/>
					);
				})
			)}
		</ForYouCard>
	);
}
