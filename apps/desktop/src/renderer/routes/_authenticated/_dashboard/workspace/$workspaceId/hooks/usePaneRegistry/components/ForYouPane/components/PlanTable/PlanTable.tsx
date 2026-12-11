import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";
import { LuChevronDown, LuChevronRight } from "react-icons/lu";
import type { PlanGrouping, PlanSortColumn } from "../../../../../../types";
import type { PlanCommands } from "../../hooks/usePlanCommands";
import { usePlanNextText } from "../../hooks/usePlanNextText";
import {
	nextPlanSort,
	type PlanSort,
	sortAndGroupPlans,
} from "../../utils/sortAndGroupPlans";
import { PLAN_STATUS_LABELS } from "../PlanStatusChip";
import { PlanTableHeader } from "./components/PlanTableHeader";
import { PlanTableRow } from "./components/PlanTableRow";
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

const COLUMN_COUNT = 6;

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

	return (
		<table className="w-full table-fixed border-collapse text-[13px] @[640px]:table-auto">
			<PlanTableHeader sort={sort} onSort={onSort} />
			{groups.map((group) => {
				const closed = group.key === "done" && !openDone;
				const Chevron = closed ? LuChevronRight : LuChevronDown;
				return (
					<tbody key={group.key}>
						{group.key !== "all" && (
							<tr>
								<th
									scope="rowgroup"
									colSpan={COLUMN_COUNT}
									className="px-1.5 pt-4 pb-1 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
								>
									{group.key === "done" ? (
										<button
											type="button"
											aria-expanded={!closed}
											onClick={() => setOpenDone((open) => !open)}
											className="inline-flex items-center gap-1 rounded-sm uppercase hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
										>
											<Chevron aria-hidden className="size-3" />
											{i18n._(PLAN_STATUS_LABELS[group.key])}
											<span className="tabular-nums">
												{" "}
												· {group.entries.length}
											</span>
										</button>
									) : (
										<>
											{i18n._(PLAN_STATUS_LABELS[group.key])}
											<span className="tabular-nums">
												{" "}
												· {group.entries.length}
											</span>
										</>
									)}
								</th>
							</tr>
						)}
						{!closed &&
							group.entries.map((entry) => (
								<PlanTableRow
									key={entry.model.plan.key}
									entry={entry}
									nextText={nextText(entry.status.next)}
									now={now}
									commands={commands}
									onOpen={() => onOpenPlan(entry.model.plan.key)}
								/>
							))}
						{closed && (
							<tr>
								<td
									colSpan={COLUMN_COUNT}
									className="px-1.5 pb-2 text-xs text-muted-foreground"
								>
									{t({
										message: plural(group.entries.length, {
											one: "# finished plan, hidden",
											other: "# finished plans, hidden",
										}),
									})}
								</td>
							</tr>
						)}
					</tbody>
				);
			})}
		</table>
	);
}
