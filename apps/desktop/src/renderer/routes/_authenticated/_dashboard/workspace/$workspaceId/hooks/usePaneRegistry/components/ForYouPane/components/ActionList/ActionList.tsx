import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Fragment, type ReactNode, useMemo, useState } from "react";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import { useRequestedRow } from "../../hooks/useRequestedRow";
import type { ListedAction } from "../../utils/buildForYouModel";
import { actionCardId } from "../ActionCard";
import { EmptyList } from "../EmptyList";
import { ForYouCard } from "../ForYouCard";
import { LoadingList } from "../LoadingList";
import { WaitingMeta } from "../WaitingMeta";
import type { WaitingRowControl } from "../WaitingRow";
import { type DayGroup, groupByDay } from "./utils/groupByDay";

type Listed = ListedAction<ForYouAction>;
export type RenderAction = (
	action: ForYouAction,
	meta: ReactNode,
	row: WaitingRowControl,
) => ReactNode;

interface ActionListProps {
	/** False until the host answered once. */
	loaded: boolean;
	/** What can be done now, newest first. */
	actions: ReadonlyArray<Listed>;
	/** What waits for something else first. */
	later: ReadonlyArray<Listed>;
	now: number;
	renderAction: RenderAction;
	/** The tab chip of the session in a workspace. */
	renderSessionChip: (workspaceId: string) => ReactNode;
	onOpenPlan: (key: string) => void;
}

const SHOWN_AT_FIRST = 15;

/** Everything only the user can do, by the day it came in, the newest on top. */
export function ActionList({
	loaded,
	actions,
	later,
	now,
	renderAction,
	renderSessionChip,
	onOpenPlan,
}: ActionListProps) {
	const { t } = useLingui();
	const [openId, setOpenId] = useState<string | null>(null);
	const [showAll, setShowAll] = useState(false);
	const requestable = useMemo(
		() =>
			[...actions, ...later].map(({ action }) => ({
				id: action.id,
				workspaceId: action.workspaceId,
				domId: actionCardId(action.id),
			})),
		[actions, later],
	);
	useRequestedRow(requestable, (id) => {
		setOpenId(id);
		if (actions.findIndex(({ action }) => action.id === id) >= SHOWN_AT_FIRST)
			setShowAll(true);
	});
	const timeOf = ({ action }: Listed) => action.createdAt;
	const totals = new Map(
		groupByDay(actions, timeOf, now).map((group) => [
			group.day,
			group.items.length,
		]),
	);
	const shown = showAll ? actions : actions.slice(0, SHOWN_AT_FIRST);
	const hidden = actions.length - shown.length;
	const groups = groupByDay(shown, timeOf, now);
	const dayTitle: Record<DayGroup, string> = {
		today: t({ message: "Today" }),
		yesterday: t({ message: "Yesterday" }),
		"this-week": t({ message: "Earlier this week" }),
		older: t({ message: "Older" }),
	};
	const row = ({ action, planKey, planTitle }: Listed) => (
		<Fragment key={action.id}>
			{renderAction(
				action,
				<WaitingMeta
					chip={renderSessionChip(action.workspaceId)}
					planTitle={planTitle}
					onOpenPlan={planKey ? () => onOpenPlan(planKey) : undefined}
					phase={action.reported?.phase ?? action.blocksPhases?.[0] ?? null}
					at={action.createdAt}
					now={now}
				/>,
				{
					open: action.id === openId,
					onToggle: () => setOpenId(action.id === openId ? null : action.id),
					chip: renderSessionChip(action.workspaceId),
				},
			)}
		</Fragment>
	);

	return (
		<div className="flex flex-col gap-3">
			{actions.length === 0 && !loaded && <LoadingList />}
			{actions.length === 0 && loaded && (
				<EmptyList title={<Trans>You need to do nothing now.</Trans>}>
					<Trans>
						When a session needs you for something it cannot do itself, it shows
						here.
					</Trans>
				</EmptyList>
			)}
			{groups.map((group) => (
				<ForYouCard
					key={group.day}
					title={
						<>
							{dayTitle[group.day]} · {totals.get(group.day)}
						</>
					}
				>
					{group.items.map(row)}
				</ForYouCard>
			))}
			{hidden > 0 && (
				<Button
					size="sm"
					variant="outline"
					className="self-start"
					onClick={() => setShowAll(true)}
				>
					{t({
						message: plural(hidden, {
							one: "Show # older action",
							other: "Show # older actions",
						}),
					})}
				</Button>
			)}
			{later.length > 0 && (
				<ForYouCard
					title={
						<>
							<Trans>Comes later</Trans> · {later.length}
						</>
					}
				>
					{later.map(row)}
				</ForYouCard>
			)}
		</div>
	);
}
