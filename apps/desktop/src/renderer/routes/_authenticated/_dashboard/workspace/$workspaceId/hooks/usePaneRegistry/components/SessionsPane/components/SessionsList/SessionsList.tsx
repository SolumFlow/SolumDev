import { Trans, useLingui } from "@lingui/react/macro";
import { Checkbox } from "@superset/ui/checkbox";
import { cn } from "@superset/ui/utils";
import { useId, useMemo, useState } from "react";
import type {
	SessionGrouping,
	SessionSortColumn,
} from "../../../../../../types";
import { GroupingPicker } from "../../../GroupingPicker";
import { OverviewCard } from "../../../OverviewCard";
import { SortButton } from "../../../SortButton";
import {
	MEDIUM_UP_CLASS,
	SESSION_GRID_CLASS,
	WIDE_ONLY_CLASS,
} from "../../constants";
import type { SessionActions } from "../../hooks/useSessionActions";
import type { SessionStatusState } from "../../hooks/useSessionStatus";
import { useTabAppearances } from "../../hooks/useTabAppearances";
import type { SessionRow as SessionRowData } from "../../utils/deriveSessionRows";
import {
	nextSessionSort,
	type SessionGroup,
	type SessionSort,
	type SessionStatusGroup,
	sortAndGroupSessions,
} from "../../utils/sortAndGroupSessions";
import {
	sessionViewKey,
	splitSessionsByAgent,
} from "../../utils/splitSessionsByAgent";
import { PlanGroup } from "../PlanGroup";
import { SessionRow } from "../SessionRow";
import { SessionsSummary } from "../SessionsSummary";

interface SessionsListProps {
	rows: SessionRowData[];
	projectName: string | null;
	statusState: SessionStatusState;
	now: number;
	actions: SessionActions;
	sort: SessionSort | undefined;
	grouping: SessionGrouping;
	onSortChange: (sort: SessionSort) => void;
	onGroupingChange: (grouping: SessionGrouping) => void;
}

/** Every session of the project except the voorman, grouped by plan, by status or not at all. */
export function SessionsList({
	rows,
	projectName,
	statusState,
	now,
	actions,
	sort,
	grouping,
	onSortChange,
	onGroupingChange,
}: SessionsListProps) {
	const { t } = useLingui();
	const tabLook = useTabAppearances();
	const statusHeading: Record<SessionStatusGroup, string> = {
		you: t({ message: "Waiting on you" }),
		failed: t({ message: "Failed" }),
		check: t({ message: "On the test server" }),
		working: t({ message: "Working" }),
		idle: t({ message: "Idle" }),
	};
	const headingOf = (group: SessionGroup): string | null => {
		if (group.kind === "plan") return group.plan;
		if (group.kind === "status") return statusHeading[group.key];
		return null;
	};
	const sortHeading = (column: SessionSortColumn, label: string) => (
		<SortButton
			direction={sort?.column === column ? sort.direction : undefined}
			onClick={() => onSortChange(nextSessionSort(sort, column))}
		>
			{label}
		</SortButton>
	);
	const showIdleId = useId();
	const [showIdle, setShowIdle] = useState(true);
	const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
	const views = useMemo(() => splitSessionsByAgent(rows), [rows]);
	const { voorman, groups } = useMemo(() => {
		const { voorman, groups } = sortAndGroupSessions(views, sort, grouping);
		return {
			voorman,
			groups: groups
				.map((group) => ({
					...group,
					rows: showIdle
						? group.rows
						: group.rows.filter((row) => row.waitingOn.kind !== "idle"),
				}))
				.filter((group) => group.rows.length > 0),
		};
	}, [views, showIdle, sort, grouping]);
	const sessionRows = voorman ? views.filter((row) => row !== voorman) : views;
	const sessionCount = sessionRows.length;
	const visibleCount = groups.reduce(
		(total, group) => total + group.rows.length,
		0,
	);
	const showGroupHeadings =
		grouping === "status" ||
		(grouping === "plan" &&
			groups.some((group) => group.kind === "plan" && group.plan !== null));
	const toggle = (id: string) =>
		setOpenIds((previous) => {
			const next = new Set(previous);
			if (!next.delete(id)) next.add(id);
			return next;
		});

	return (
		<div className="flex flex-col gap-3">
			<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
				<SessionsSummary rows={sessionRows} />
				<div className="ml-auto">
					<GroupingPicker
						value={grouping}
						onChange={onGroupingChange}
						options={[
							{ value: "plan", label: t({ message: "By plan" }) },
							{ value: "status", label: t({ message: "By status" }) },
							{ value: "none", label: t({ message: "None" }) },
						]}
					/>
				</div>
				<label
					htmlFor={showIdleId}
					className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground"
				>
					<Checkbox
						id={showIdleId}
						checked={showIdle}
						onCheckedChange={(checked) => setShowIdle(checked === true)}
					/>
					<Trans>Show idle sessions</Trans>
				</label>
			</div>
			{sessionCount === 0 ? (
				<p className="m-0 rounded-lg border border-dashed border-border px-4 py-8 text-center text-muted-foreground">
					{projectName === null ? (
						<Trans>This workspace does not belong to a project.</Trans>
					) : (
						<Trans>No sessions in this project.</Trans>
					)}
				</p>
			) : (
				<section aria-label={t({ message: "All sessions" })}>
					<div
						className={cn(
							SESSION_GRID_CLASS,
							"px-[11px] pb-0.5 text-[11px] font-semibold text-muted-foreground/80",
						)}
					>
						<span />
						<span>{sortHeading("session", t({ message: "Session" }))}</span>
						<span className={MEDIUM_UP_CLASS}>
							<Trans>Working on</Trans>
						</span>
						<span>{sortHeading("status", t({ message: "Waiting on" }))}</span>
						<span className={WIDE_ONLY_CLASS}>
							{sortHeading("checks", t({ message: "Checks" }))}
						</span>
						<span className={WIDE_ONLY_CLASS}>
							<Trans>Worktree</Trans>
						</span>
						<span className={WIDE_ONLY_CLASS}>
							<Trans>Port</Trans>
						</span>
						<span />
					</div>
					<div className="mt-1.5 flex flex-col gap-3">
						{groups.map((group) => {
							const items = group.rows.map((row) => (
								<SessionRow
									key={sessionViewKey(row)}
									row={row}
									voorman={voorman}
									now={now}
									statusReady={statusState === "ready"}
									open={openIds.has(sessionViewKey(row))}
									onToggle={() => toggle(sessionViewKey(row))}
									actions={actions}
									look={tabLook(
										row.workspaceId,
										row.agentSessions[0]?.terminalId ?? row.agentTerminalId,
									)}
								/>
							));
							return showGroupHeadings ? (
								<PlanGroup
									key={group.key}
									plan={headingOf(group)}
									count={group.rows.length}
								>
									{items}
								</PlanGroup>
							) : (
								<OverviewCard key={group.key}>{items}</OverviewCard>
							);
						})}
					</div>
					{visibleCount < sessionCount && (
						<p className="m-0 mt-2 text-xs text-muted-foreground">
							{t({
								message: `${sessionCount - visibleCount} idle sessions hidden`,
							})}
						</p>
					)}
				</section>
			)}
			<p className="m-0 text-[11.5px] text-muted-foreground/70">
				<Trans>
					Plan and step come from the status file the agent keeps, checks from
					the test server scripts, the worktree from git.
				</Trans>
			</p>
		</div>
	);
}
