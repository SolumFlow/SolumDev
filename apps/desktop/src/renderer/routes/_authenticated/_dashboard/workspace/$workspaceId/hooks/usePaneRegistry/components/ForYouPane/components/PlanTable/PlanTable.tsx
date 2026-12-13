import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useState } from "react";
import { LuChevronDown, LuChevronRight } from "react-icons/lu";
import type { PlanGrouping } from "../../../../../../types";
import { useTabAppearances } from "../../../SessionsPane/hooks/useTabAppearances";
import type { PlanCommands } from "../../hooks/usePlanCommands";
import { usePlanNextText } from "../../hooks/usePlanNextText";
import {
	type PlanSort,
	sortAndGroupPlans,
} from "../../utils/sortAndGroupPlans";
import { ForYouCard, type ForYouCardLead } from "../ForYouCard";
import { PLAN_WHERE_LABELS } from "../PlanLocationChip";
import { PLAN_STATUS_LABELS } from "../PlanStatusChip";
import { PlanTableRow } from "./components/PlanTableRow";
import type { PlanTableEntry } from "./types";

type GroupKey = ReturnType<typeof sortAndGroupPlans>[number]["key"];

const GROUP_LEAD: Record<Exclude<GroupKey, "all">, ForYouCardLead> = {
	you: "you",
	check: "info",
	running: "busy",
	paused: "paused",
	queued: "info",
	stuck: "mute",
	"done-open": "ok",
	later: "mute",
	done: "ok",
	branch: "info",
	dev: "ok",
	main: "ok",
	unknown: "mute",
};

interface PlanTableProps {
	entries: PlanTableEntry[];
	sort: PlanSort | undefined;
	grouping: PlanGrouping;
	now: number;
	commands: PlanCommands;
	onOpenPlan: (key: string) => void;
}

/** Every plan in a card per group; finished plans wait in a closed group. */
export function PlanTable({
	entries,
	sort,
	grouping,
	now,
	commands,
	onOpenPlan,
}: PlanTableProps) {
	const { t, i18n } = useLingui();
	const nextText = usePlanNextText(now);
	const tabLook = useTabAppearances();
	const [openDone, setOpenDone] = useState(false);
	const groups = sortAndGroupPlans(entries, sort, grouping);
	const groupLabel = (key: Exclude<GroupKey, "all">) =>
		i18n._(
			key in PLAN_WHERE_LABELS
				? PLAN_WHERE_LABELS[key as keyof typeof PLAN_WHERE_LABELS]
				: PLAN_STATUS_LABELS[key as keyof typeof PLAN_STATUS_LABELS],
		);

	return (
		<div className="flex flex-col gap-3.5">
			{groups.map((group) => {
				const closed = group.key === "done" && !openDone;
				const Chevron = closed ? LuChevronRight : LuChevronDown;
				const count = (
					<span className="tabular-nums"> · {group.entries.length}</span>
				);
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
							{count}
						</button>
					) : (
						<>
							{groupLabel(group.key)}
							{count}
						</>
					);
				return (
					<ForYouCard
						key={group.key}
						title={title}
						lead={group.key === "all" ? undefined : GROUP_LEAD[group.key]}
					>
						{closed ? (
							<p className="m-0 px-4 py-2.5 text-xs text-muted-foreground">
								{t({
									message: plural(group.entries.length, {
										one: "# finished plan, hidden",
										other: "# finished plans, hidden",
									}),
								})}
							</p>
						) : (
							group.entries.map((entry) => (
								<PlanTableRow
									key={entry.model.plan.key}
									entry={entry}
									nextText={nextText(entry.status.next)}
									now={now}
									commands={commands}
									tabLook={tabLook}
									onOpen={() => onOpenPlan(entry.model.plan.key)}
								/>
							))
						)}
					</ForYouCard>
				);
			})}
		</div>
	);
}
