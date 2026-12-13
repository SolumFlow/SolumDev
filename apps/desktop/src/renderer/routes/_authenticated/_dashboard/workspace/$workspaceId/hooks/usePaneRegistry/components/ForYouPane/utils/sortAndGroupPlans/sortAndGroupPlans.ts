import type {
	PlanGrouping,
	PlanSortColumn,
	SortDirection,
} from "../../../../../../types";
import type { PlanWhere } from "../buildForYouModel";
import {
	PLAN_STATUS_ORDER,
	type PlanStatusKind,
	STUCK_AFTER_MS,
} from "../planStatus";

const WHERE_ORDER: readonly PlanWhere[] = ["branch", "dev", "main", "unknown"];

/** Who moves a plan on, from "the user" down to "nobody for days" and "it is done". */
export const PLAN_TURN_ORDER = [
	"you",
	"moving",
	"next",
	"idle",
	"silent",
	"finished",
] as const;

export type PlanTurn = (typeof PLAN_TURN_ORDER)[number];

/**
 * The group a plan belongs in. A plan that never started and had no word for
 * two days stands with the silent ones: nothing moves it by itself either.
 */
export function planTurn(
	status: { kind: PlanStatusKind; updatedAt: number | null },
	now: number,
): PlanTurn {
	switch (status.kind) {
		case "you":
			return "you";
		case "check":
		case "running":
			return "moving";
		case "queued":
			return "next";
		case "paused":
			return "idle";
		case "later":
			return status.updatedAt !== null &&
				now - status.updatedAt <= STUCK_AFTER_MS
				? "idle"
				: "silent";
		case "stuck":
			return "silent";
		case "done-open":
		case "done":
			return "finished";
	}
}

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
	/** Whose turn it is, a place of the work, or "all" when the table is not grouped. */
	key: PlanTurn | PlanWhere | "all";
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

/** Groups by whose turn it is or by where the work is, in a fixed order: finished plans and unknown places come last. */
export function sortAndGroupPlans<T extends SortablePlan>(
	entries: T[],
	sort: PlanSort | undefined,
	grouping: PlanGrouping,
	now: number,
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
	return PLAN_TURN_ORDER.map((turn) => ({
		key: turn,
		entries: sorted.filter((entry) => planTurn(entry.status, now) === turn),
	})).filter((group) => group.entries.length > 0);
}
