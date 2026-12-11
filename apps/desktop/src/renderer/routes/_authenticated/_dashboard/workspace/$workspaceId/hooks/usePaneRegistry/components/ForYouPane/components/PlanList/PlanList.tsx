import { Trans, useLingui } from "@lingui/react/macro";
import { formatClockTime } from "@superset/i18n/format";
import type { PlanGrouping } from "../../../../../../types";
import { GroupingPicker } from "../../../GroupingPicker";
import type { PlanCommands } from "../../hooks/usePlanCommands";
import type { PlanSort } from "../../utils/sortAndGroupPlans";
import { PlanTable, type PlanTableEntry } from "../PlanTable";

interface PlanListProps {
	entries: PlanTableEntry[];
	now: number;
	asOf: { ref: string; fetchedAt: number | null } | null;
	plansState: "loading" | "ready" | "unavailable";
	sort: PlanSort | undefined;
	grouping: PlanGrouping;
	onSortChange: (sort: PlanSort) => void;
	onGroupingChange: (grouping: PlanGrouping) => void;
	commands: PlanCommands;
	onOpenPlan: (key: string) => void;
}

/** Every plan of the project, as of the base branch and the workspaces on top. */
export function PlanList({
	entries,
	now,
	asOf,
	plansState,
	sort,
	grouping,
	onSortChange,
	onGroupingChange,
	commands,
	onOpenPlan,
}: PlanListProps) {
	const { t } = useLingui();
	return (
		<section
			aria-label={t({ message: "Plans" })}
			className="flex flex-col gap-2"
		>
			<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
				{asOf && (
					<p className="m-0 text-[11px] text-muted-foreground">
						{asOf.fetchedAt
							? t({
									message: `as on ${asOf.ref} at ${formatClockTime(asOf.fetchedAt)}`,
								})
							: t({ message: `as on ${asOf.ref}` })}
					</p>
				)}
				<div className="ml-auto">
					<GroupingPicker
						value={grouping}
						onChange={onGroupingChange}
						options={[
							{ value: "status", label: t({ message: "By status" }) },
							{ value: "where", label: t({ message: "By branch" }) },
							{ value: "none", label: t({ message: "None" }) },
						]}
					/>
				</div>
			</div>
			{plansState === "unavailable" && (
				<output className="block rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
					<Trans>
						The host service did not give the plans. Actions and questions still
						show.
					</Trans>
				</output>
			)}
			{plansState === "ready" && entries.length === 0 ? (
				<p className="m-0 py-3 text-xs text-muted-foreground">
					<Trans>No open plans found in plans/ of this project.</Trans>
				</p>
			) : (
				<PlanTable
					entries={entries}
					sort={sort}
					grouping={grouping}
					onSortChange={onSortChange}
					now={now}
					commands={commands}
					onOpenPlan={onOpenPlan}
				/>
			)}
		</section>
	);
}
