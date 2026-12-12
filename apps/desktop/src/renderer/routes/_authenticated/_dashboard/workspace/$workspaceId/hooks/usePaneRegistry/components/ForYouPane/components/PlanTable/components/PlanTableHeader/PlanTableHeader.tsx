import { useLingui } from "@lingui/react/macro";
import type { PlanSortColumn } from "../../../../../../../../types";
import { SortButton } from "../../../../../SortButton";
import type { PlanSort } from "../../../../utils/sortAndGroupPlans";
import { NEXT_CELL_CLASS, WIDE_CELL_CLASS } from "../../constants";

interface PlanTableHeaderProps {
	sort: PlanSort | undefined;
	onSort: (column: PlanSortColumn) => void;
}

const ARIA_SORT = { asc: "ascending", desc: "descending" } as const;

export function PlanTableHeader({ sort, onSort }: PlanTableHeaderProps) {
	const { t } = useLingui();
	const heading = (
		column: PlanSortColumn,
		label: string,
		className?: string,
	) => {
		const direction = sort?.column === column ? sort.direction : undefined;
		return (
			<th
				scope="col"
				aria-sort={direction ? ARIA_SORT[direction] : undefined}
				className={className}
			>
				<SortButton direction={direction} onClick={() => onSort(column)}>
					{label}
				</SortButton>
			</th>
		);
	};
	return (
		<thead className="text-left text-[11px] text-muted-foreground/80 [&_th]:px-1.5 [&_th:first-child]:pl-3 [&_th]:pb-1.5 [&_th]:font-semibold">
			<tr>
				{heading("plan", t({ message: "Plan" }))}
				{heading("status", t({ message: "Status" }))}
				<th scope="col" className={WIDE_CELL_CLASS}>
					{t({ message: "On", context: "where the work of a plan is" })}
				</th>
				{heading("phases", t({ message: "Phases" }), WIDE_CELL_CLASS)}
				<th scope="col" className={NEXT_CELL_CLASS}>
					{t({ message: "What now" })}
				</th>
				{heading("updated", t({ message: "Updated" }), WIDE_CELL_CLASS)}
				<th scope="col" className={WIDE_CELL_CLASS}>
					<span className="sr-only">{t({ message: "Commands" })}</span>
				</th>
			</tr>
		</thead>
	);
}
