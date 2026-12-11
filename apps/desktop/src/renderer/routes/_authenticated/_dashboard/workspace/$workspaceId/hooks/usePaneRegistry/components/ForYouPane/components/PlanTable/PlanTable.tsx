import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";
import { LuChevronDown, LuChevronRight } from "react-icons/lu";
import type { PlanGrouping, PlanSortColumn } from "../../../../../../types";
import { OverviewCard } from "../../../OverviewCard";
import type { PlanCommands } from "../../hooks/usePlanCommands";
import { usePlanNextText } from "../../hooks/usePlanNextText";
import {
	nextPlanSort,
	type PlanSort,
	sortAndGroupPlans,
} from "../../utils/sortAndGroupPlans";
import { PLAN_WHERE_LABELS } from "../PlanLocationChip";
import { PLAN_STATUS_LABELS } from "../PlanStatusChip";
import { PlanTableColumns } from "./components/PlanTableColumns";
import { PlanTableHeader } from "./components/PlanTableHeader";
import { PlanTableRow } from "./components/PlanTableRow";
import { PLAN_TABLE_CLASS } from "./constants";
import type { PlanTableEntry } from "./types";

interface PlanTableProps {
	entries: PlanTableEntry[];
	sort: PlanSort | undefined;
	grouping: PlanGrouping;
	onSortChange: (sort: PlanSort) => void;
	now: number;
	commands: PlanCommands;
	onOpenPlan: (key: string) => void;
}

/** Every plan with its status and what it needs; finished plans wait in a closed group. */
export function PlanTable({
	entries,
	sort,
	grouping,
	onSortChange,
	now,
	commands,
	onOpenPlan,
}: PlanTableProps) {
	const { t, i18n } = useLingui();
	const nextText = usePlanNextText(now);
	const [openDone, setOpenDone] = useState(false);
	const groups = sortAndGroupPlans(entries, sort, grouping);
	const onSort = (column: PlanSortColumn) =>
		onSortChange(nextPlanSort(sort, column));
	const groupLabel = (key: Exclude<(typeof groups)[number]["key"], "all">) =>
		i18n._(
			key in PLAN_WHERE_LABELS
				? PLAN_WHERE_LABELS[key as keyof typeof PLAN_WHERE_LABELS]
				: PLAN_STATUS_LABELS[key as keyof typeof PLAN_STATUS_LABELS],
		);

	return (
		<div className="flex flex-col gap-3">
			<div className="px-px">
				<table className={PLAN_TABLE_CLASS}>
					<PlanTableColumns />
					<PlanTableHeader sort={sort} onSort={onSort} />
				</table>
			</div>
			{groups.map((group) => {
				const closed = group.key === "done" && !openDone;
				const Chevron = closed ? LuChevronRight : LuChevronDown;
				const title =
					group.key === "all" ? undefined : group.key === "done" ? (
						<button
							type="button"
							aria-expanded={!closed}
							onClick={() => setOpenDone((open) => !open)}
							className="inline-flex items-center gap-1 rounded-sm uppercase hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
						>
							<Chevron aria-hidden className="size-3" />
							{groupLabel(group.key)}
							<span className="tabular-nums"> · {group.entries.length}</span>
						</button>
					) : (
						groupLabel(group.key)
					);
				return (
					<OverviewCard
						key={group.key}
						title={title}
						count={
							group.key === "all" || group.key === "done"
								? undefined
								: group.entries.length
						}
					>
						{closed ? (
							<p className="m-0 px-3 py-2 text-xs text-muted-foreground">
								{t({
									message: plural(group.entries.length, {
										one: "# finished plan, hidden",
										other: "# finished plans, hidden",
									}),
								})}
							</p>
						) : (
							<table className={PLAN_TABLE_CLASS}>
								<PlanTableColumns />
								<tbody className="[&>tr:last-child]:border-b-0">
									{group.entries.map((entry) => (
										<PlanTableRow
											key={entry.model.plan.key}
											entry={entry}
											nextText={nextText(entry.status.next)}
											now={now}
											commands={commands}
											onOpen={() => onOpenPlan(entry.model.plan.key)}
										/>
									))}
								</tbody>
							</table>
						)}
					</OverviewCard>
				);
			})}
		</div>
	);
}
