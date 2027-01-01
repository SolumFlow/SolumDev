import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { Checkbox } from "@superset/ui/checkbox";
import { useId, useMemo, useState } from "react";
import type { SessionGrouping } from "../../../../../../types";
import { GroupingPicker } from "../../../GroupingPicker";
import type { SessionActions } from "../../../SessionsPane/hooks/useSessionActions";
import type { SessionStatusState } from "../../../SessionsPane/hooks/useSessionStatus";
import { useTabAppearances } from "../../../SessionsPane/hooks/useTabAppearances";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import {
	type SessionGroup,
	type SessionSort,
	type SessionStatusGroup,
	sortAndGroupSessions,
} from "../../../SessionsPane/utils/sortAndGroupSessions";
import {
	sessionViewKey,
	splitSessionsByAgent,
} from "../../../SessionsPane/utils/splitSessionsByAgent";
import { ForYouCard } from "../ForYouCard";
import { SessionTableRow } from "./components/SessionTableRow";

interface SessionTableProps {
	rows: SessionRow[];
	projectName: string | null;
	statusState: SessionStatusState;
	now: number;
	actions: SessionActions;
	sort: SessionSort | undefined;
	grouping: SessionGrouping;
	onGroupingChange: (grouping: SessionGrouping) => void;
	/** Goes to what the session in this workspace asks. */
	onAnswer: (workspaceId: string) => void;
}

/** Every session of the project as one table, the voorman first. */
export function SessionTable({
	rows,
	projectName,
	statusState,
	now,
	actions,
	sort,
	grouping,
	onGroupingChange,
	onAnswer,
}: SessionTableProps) {
	const { t } = useLingui();
	const tabLook = useTabAppearances();
	const showIdleId = useId();
	const [showIdle, setShowIdle] = useState(true);
	const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
	const views = useMemo(() => splitSessionsByAgent(rows), [rows]);
	const { voorman, groups } = useMemo(() => {
		const sorted = sortAndGroupSessions(views, sort, grouping);
		return {
			voorman: sorted.voorman,
			groups: sorted.groups
				.map((group) => ({
					...group,
					rows: showIdle
						? group.rows
						: group.rows.filter((row) => row.waitingOn.kind !== "idle"),
				}))
				.filter((group) => group.rows.length > 0),
		};
	}, [views, showIdle, sort, grouping]);
	const sessionCount = voorman ? views.length - 1 : views.length;
	const visibleCount = groups.reduce(
		(total, group) => total + group.rows.length,
		0,
	);
	const statusHeading: Record<SessionStatusGroup, string> = {
		you: t({ message: "Waiting on you" }),
		failed: t({ message: "Failed" }),
		check: t({ message: "On the test server" }),
		working: t({ message: "Working" }),
		idle: t({ message: "Idle" }),
	};
	const headingOf = (group: SessionGroup): string | null => {
		if (group.kind === "plan") {
			return group.plan ?? t({ message: "Without a plan" });
		}
		if (group.kind === "status") return statusHeading[group.key];
		return null;
	};
	const toggle = (id: string) =>
		setOpenIds((previous) => {
			const next = new Set(previous);
			if (!next.delete(id)) next.add(id);
			return next;
		});
	const renderRow = (row: SessionRow, isVoorman: boolean) => {
		const key = sessionViewKey(row);
		return (
			<SessionTableRow
				key={key}
				row={row}
				voorman={voorman}
				isVoorman={isVoorman}
				now={now}
				statusReady={statusState === "ready"}
				open={openIds.has(key)}
				onToggle={() => toggle(key)}
				actions={actions}
				onAnswer={() => onAnswer(row.workspaceId)}
				look={tabLook(
					row.workspaceId,
					row.agentSessions[0]?.terminalId ?? row.agentTerminalId,
				)}
			/>
		);
	};

	if (views.length === 0) {
		return (
			<p className="m-0 rounded-xl border border-dashed border-border px-4 py-8 text-center text-muted-foreground">
				{projectName === null ? (
					<Trans>This workspace does not belong to a project.</Trans>
				) : (
					<Trans>No sessions in this project.</Trans>
				)}
			</p>
		);
	}
	return (
		<div className="flex flex-col gap-2">
			<div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
				<GroupingPicker
					value={grouping}
					onChange={onGroupingChange}
					options={[
						{ value: "none", label: t({ message: "None" }) },
						{ value: "plan", label: t({ message: "By plan" }) },
						{ value: "status", label: t({ message: "By status" }) },
					]}
				/>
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
			<ForYouCard className="overflow-hidden">
				<section aria-label={t({ message: "All sessions" })}>
					{voorman && renderRow(voorman, true)}
					{groups.map((group) => {
						const heading = headingOf(group);
						return (
							<div key={group.key}>
								{heading !== null && (
									<h3 className="m-0 flex items-baseline gap-2 border-b border-border bg-muted/40 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
										<span className="truncate">{heading}</span>
										<span className="shrink-0 font-normal normal-case tracking-normal">
											{t({
												message: plural(group.rows.length, {
													one: "# session",
													other: "# sessions",
												}),
											})}
										</span>
									</h3>
								)}
								{group.rows.map((row) => renderRow(row, false))}
							</div>
						);
					})}
				</section>
			</ForYouCard>
			{visibleCount < sessionCount && (
				<p className="m-0 text-xs text-muted-foreground">
					{t({
						message: `${sessionCount - visibleCount} idle sessions hidden`,
					})}
				</p>
			)}
		</div>
	);
}
