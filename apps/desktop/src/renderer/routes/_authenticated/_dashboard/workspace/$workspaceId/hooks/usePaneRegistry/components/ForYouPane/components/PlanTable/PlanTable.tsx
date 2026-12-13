import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { useState } from "react";
import { LuChevronDown, LuChevronRight } from "react-icons/lu";
import type { PlanGrouping } from "../../../../../../types";
import { useTabAppearances } from "../../../SessionsPane/hooks/useTabAppearances";
import type { PlanCommands } from "../../hooks/usePlanCommands";
import { usePlanNextText } from "../../hooks/usePlanNextText";
import type { PlanWhere } from "../../utils/buildForYouModel";
import {
	type PlanSort,
	type PlanTurn,
	sortAndGroupPlans,
} from "../../utils/sortAndGroupPlans";
import { ForYouCard, type ForYouCardLead } from "../ForYouCard";
import { PLAN_WHERE_LABELS } from "../PlanLocationChip";
import { PlanTableRow } from "./components/PlanTableRow";
import { CLOSED_AT_FIRST, PLAN_TURN_LABELS } from "./constants";
import type { PlanTableEntry } from "./types";

type GroupKey = PlanTurn | PlanWhere;

const GROUP_LEAD: Record<GroupKey, ForYouCardLead> = {
	you: "you",
	moving: "busy",
	next: "info",
	idle: "mute",
	silent: "mute",
	finished: "ok",
	branch: "info",
	dev: "ok",
	main: "ok",
	unknown: "mute",
};

function isTurn(key: GroupKey): key is PlanTurn {
	return key in PLAN_TURN_LABELS;
}

interface PlanTableProps {
	entries: PlanTableEntry[];
	sort: PlanSort | undefined;
	grouping: PlanGrouping;
	now: number;
	commands: PlanCommands;
	onOpenPlan: (key: string) => void;
}

/** Every plan in a card per group; silent and finished plans wait in a closed group. */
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
	const [opened, setOpened] = useState<ReadonlySet<PlanTurn>>(new Set());
	const groups = sortAndGroupPlans(entries, sort, grouping, now);
	const toggle = (turn: PlanTurn) =>
		setOpened((current) => {
			const next = new Set(current);
			if (!next.delete(turn)) next.add(turn);
			return next;
		});
	const hiddenText = (turn: PlanTurn, count: number) =>
		turn === "silent"
			? t({
					message: plural(count, {
						one: "# plan without word for more than two days, hidden",
						other: "# plans without word for more than two days, hidden",
					}),
				})
			: t({
					message: plural(count, {
						one: "# finished plan, hidden",
						other: "# finished plans, hidden",
					}),
				});

	return (
		<div className="flex flex-col gap-3.5">
			{groups.map((group) => {
				const key = group.key;
				const rows = group.entries.map((entry) => (
					<PlanTableRow
						key={entry.model.plan.key}
						entry={entry}
						nextText={nextText(entry.status.next)}
						now={now}
						commands={commands}
						tabLook={tabLook}
						onOpen={() => onOpenPlan(entry.model.plan.key)}
					/>
				));
				if (key === "all") return <ForYouCard key={key}>{rows}</ForYouCard>;
				const label = i18n._(
					isTurn(key) ? PLAN_TURN_LABELS[key] : PLAN_WHERE_LABELS[key],
				);
				const count = (
					<span className="tabular-nums"> · {group.entries.length}</span>
				);
				if (!isTurn(key) || !CLOSED_AT_FIRST.has(key)) {
					return (
						<ForYouCard
							key={key}
							lead={GROUP_LEAD[key]}
							title={
								<>
									{label}
									{count}
								</>
							}
						>
							{rows}
						</ForYouCard>
					);
				}
				const open = opened.has(key);
				const Chevron = open ? LuChevronDown : LuChevronRight;
				return (
					<ForYouCard
						key={key}
						lead={GROUP_LEAD[key]}
						title={
							<button
								type="button"
								aria-expanded={open}
								onClick={() => toggle(key)}
								className="inline-flex items-center gap-1 rounded-sm uppercase hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
							>
								<Chevron aria-hidden className="size-3" />
								{label}
								{count}
							</button>
						}
					>
						{!open && (
							<p className="m-0 px-4 py-2.5 text-xs text-muted-foreground">
								{hiddenText(key, group.entries.length)}
							</p>
						)}
						{open && key === "silent" && (
							<p className="m-0 border-border border-b px-4 py-2.5 text-xs text-muted-foreground">
								<Trans>
									Nothing happened to these plans for more than two days. They
									do not get a turn by themselves; the button on a row starts
									one.
								</Trans>
							</p>
						)}
						{open && rows}
					</ForYouCard>
				);
			})}
		</div>
	);
}
