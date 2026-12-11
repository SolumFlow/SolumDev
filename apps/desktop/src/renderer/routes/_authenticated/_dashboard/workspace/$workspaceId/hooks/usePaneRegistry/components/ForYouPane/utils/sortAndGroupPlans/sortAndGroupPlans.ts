import type {
	PlanGrouping,
	PlanSortColumn,
	SortDirection,
} from "../../../../../../types";
import type { PlanWhere } from "../buildForYouModel";
import { PLAN_STATUS_ORDER, type PlanStatusKind } from "../planStatus";

const WHERE_ORDER: readonly PlanWhere[] = ["branch", "dev", "main", "unknown"];

export interface PlanSort {
	column: PlanSortColumn;
	direction: SortDirection;
}

export interface SortablePlan {
	model: {
		plan: { key: string; title: string; location?: { where: PlanWhere } };
		doneCount: number;
		phases: unknown[];
	};
	status: { kind: PlanStatusKind; updatedAt: number | null };
}

export interface PlanTableGroup<T> {
	/** A status, a place of the work, or "all" when the table is not grouped. */
	key: PlanStatusKind | PlanWhere | "all";
	entries: T[];
}

/** A new column sorts newest first for time, A to Z for the rest; the same column flips. */
export function nextPlanSort(
	current: PlanSort | undefined,
	column: PlanSortColumn,
): PlanSort {
	if (current?.column === column) {
		return {
			column,
			direction: current.direction === "asc" ? "desc" : "asc",
		};
	}
	return { column, direction: column === "updated" ? "desc" : "asc" };
}

function share(entry: SortablePlan): number {
	const total = entry.model.phases.length;
	return total === 0 ? 0 : entry.model.doneCount / total;
}

function compare(
	column: PlanSortColumn,
): (a: SortablePlan, b: SortablePlan) => number {
	switch (column) {
		case "plan":
			return (a, b) =>
				a.model.plan.title.localeCompare(b.model.plan.title, undefined, {
					sensitivity: "base",
					numeric: true,
				});
		case "status":
			return (a, b) =>
				PLAN_STATUS_ORDER.indexOf(a.status.kind) -
				PLAN_STATUS_ORDER.indexOf(b.status.kind);
		case "phases":
			return (a, b) => share(a) - share(b);
		case "updated":
			return (a, b) =>
				(a.status.updatedAt ?? Number.NEGATIVE_INFINITY) -
				(b.status.updatedAt ?? Number.NEGATIVE_INFINITY);
	}
}

/** Without a sort the plans keep the model's order: waiting plans first. */
export function sortPlans<T extends SortablePlan>(
	entries: T[],
	sort: PlanSort | undefined,
): T[] {
	if (!sort) return entries;
	const by = compare(sort.column);
	const sign = sort.direction === "asc" ? 1 : -1;
	return entries
		.map((entry, index) => ({ entry, index }))
		.sort((a, b) => sign * by(a.entry, b.entry) || a.index - b.index)
		.map(({ entry }) => entry);
}

/** Groups by status or by where the work is, in a fixed order: finished plans and unknown places come last. */
export function sortAndGroupPlans<T extends SortablePlan>(
	entries: T[],
	sort: PlanSort | undefined,
	grouping: PlanGrouping,
): PlanTableGroup<T>[] {
	const sorted = sortPlans(entries, sort);
	if (grouping === "none") {
		return sorted.length > 0 ? [{ key: "all", entries: sorted }] : [];
	}
	if (grouping === "where") {
		return WHERE_ORDER.map((where) => ({
			key: where,
			entries: sorted.filter(
				(entry) => (entry.model.plan.location?.where ?? "unknown") === where,
			),
		})).filter((group) => group.entries.length > 0);
	}
	return PLAN_STATUS_ORDER.map((kind) => ({
		key: kind,
		entries: sorted.filter((entry) => entry.status.kind === kind),
	})).filter((group) => group.entries.length > 0);
}
