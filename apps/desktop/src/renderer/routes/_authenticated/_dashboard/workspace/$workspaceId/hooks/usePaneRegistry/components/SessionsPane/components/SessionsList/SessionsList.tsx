import { Trans, useLingui } from "@lingui/react/macro";
import { Checkbox } from "@superset/ui/checkbox";
import { cn } from "@superset/ui/utils";
import { useId, useMemo, useState } from "react";
import {
	MEDIUM_UP_CLASS,
	SESSION_GRID_CLASS,
	WIDE_ONLY_CLASS,
} from "../../constants";
import type { SessionActions } from "../../hooks/useSessionActions";
import type { SessionStatusState } from "../../hooks/useSessionStatus";
import type { SessionRow as SessionRowData } from "../../utils/deriveSessionRows";
import { groupSessionsByPlan } from "../../utils/groupSessionsByPlan";
import { PlanGroup } from "../PlanGroup";
import { SessionRow } from "../SessionRow";
import { SessionsSummary } from "../SessionsSummary";

interface SessionsListProps {
	rows: SessionRowData[];
	projectName: string | null;
	statusState: SessionStatusState;
	now: number;
	actions: SessionActions;
}

/** Every session of the project except the voorman, grouped by plan. */
export function SessionsList({
	rows,
	projectName,
	statusState,
	now,
	actions,
}: SessionsListProps) {
	const { t } = useLingui();
	const showIdleId = useId();
	const [showIdle, setShowIdle] = useState(true);
	const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
	const { voorman, groups } = useMemo(() => {
		const { voorman, groups } = groupSessionsByPlan(rows);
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
	}, [rows, showIdle]);
	const sessionRows = voorman ? rows.filter((row) => row !== voorman) : rows;
	const sessionCount = sessionRows.length;
	const visibleCount = groups.reduce(
		(total, group) => total + group.rows.length,
		0,
	);
	const showGroupHeadings = groups.some((group) => group.plan !== null);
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
				<label
					htmlFor={showIdleId}
					className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground"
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
						aria-hidden
						className={cn(
							SESSION_GRID_CLASS,
							"px-[11px] pb-0.5 text-[11px] font-semibold text-muted-foreground/80",
						)}
					>
						<span />
						<span>
							<Trans>Session</Trans>
						</span>
						<span className={MEDIUM_UP_CLASS}>
							<Trans>Working on</Trans>
						</span>
						<span>
							<Trans>Waiting on</Trans>
						</span>
						<span className={WIDE_ONLY_CLASS}>
							<Trans>Checks</Trans>
						</span>
						<span className={WIDE_ONLY_CLASS}>
							<Trans>Worktree</Trans>
						</span>
						<span className={WIDE_ONLY_CLASS}>
							<Trans>Port</Trans>
						</span>
						<span />
					</div>
					<div className="mt-1.5 flex flex-col gap-4">
						{groups.map((group) => {
							const items = group.rows.map((row) => (
								<SessionRow
									key={row.workspaceId}
									row={row}
									voorman={voorman}
									now={now}
									statusReady={statusState === "ready"}
									open={openIds.has(row.workspaceId)}
									onToggle={() => toggle(row.workspaceId)}
									actions={actions}
								/>
							));
							return showGroupHeadings ? (
								<PlanGroup
									key={group.key}
									plan={group.plan}
									count={group.rows.length}
								>
									{items}
								</PlanGroup>
							) : (
								<div key={group.key} className="flex flex-col gap-1.5">
									{items}
								</div>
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
