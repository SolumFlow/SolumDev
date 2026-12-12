import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { LuChevronDown } from "react-icons/lu";
import { focusQuestionCard } from "../../../QuestionCard";
import {
	MEDIUM_UP_CLASS,
	SESSION_GRID_CLASS,
	WIDE_ONLY_CLASS,
} from "../../constants";
import type { SessionActions } from "../../hooks/useSessionActions";
import type { SessionRow as SessionRowData } from "../../utils/deriveSessionRows";
import { CheckBadges } from "../CheckBadges";
import { PortButton } from "../PortButton";
import { SessionDetail } from "../SessionDetail";
import { SessionTabChip, type TabLook } from "../SessionTabChip";
import { WaitLabel } from "../WaitLabel";
import { ActivityCell } from "./components/ActivityCell";
import { AgentDot } from "./components/AgentDot";
import { WorktreeCell } from "./components/WorktreeCell";

interface SessionRowProps {
	row: SessionRowData;
	voorman: SessionRowData | null;
	now: number;
	statusReady: boolean;
	open: boolean;
	onToggle: () => void;
	actions: SessionActions;
	/** How the session's terminal tab looks; absent shows the plain name. */
	look?: TabLook | null;
}

function Pending() {
	return <span className="text-xs text-muted-foreground/50">…</span>;
}

export function SessionRow({
	row,
	voorman,
	now,
	statusReady,
	open,
	onToggle,
	actions,
	look = null,
}: SessionRowProps) {
	const { t } = useLingui();
	const plan =
		row.activity && !row.activity.unreadable ? row.activity.plan : null;
	const needsYou =
		row.waitingOn.kind === "you" ||
		row.waitingOn.kind === "failed" ||
		row.waitingOn.kind === "stale-check";
	const showAnswer = row.waitingOn.kind === "questions";
	const showPlan = Boolean(plan) && (needsYou || showAnswer);
	const terminalNumber = row.agentSessions[0]?.number ?? null;
	return (
		<div
			className={cn(
				"border-border border-b transition-colors last:border-b-0 hover:bg-accent/40",
				open && "bg-accent/40",
				row.waitingOn.kind === "failed" &&
					"bg-destructive/5 shadow-[inset_3px_0_0_var(--destructive)] hover:bg-destructive/10",
			)}
		>
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: the chevron button is the keyboard control for the same toggle */}
			{/* biome-ignore lint/a11y/noStaticElementInteractions: see above */}
			<div
				onClick={onToggle}
				className={cn(SESSION_GRID_CLASS, "cursor-pointer items-center p-2.5")}
			>
				<AgentDot status={row.agentStatus} />
				<span className="flex min-w-0 flex-col gap-px">
					{look ? (
						<SessionTabChip
							name={row.name}
							look={look}
							className="self-start font-semibold"
						/>
					) : (
						<span className="truncate font-semibold">{row.name}</span>
					)}
					<span className="truncate font-mono text-[11px] text-muted-foreground">
						{row.branch}
						{terminalNumber !== null && (
							<span className="font-sans">
								{" · "}
								<Trans>terminal {terminalNumber}</Trans>
							</span>
						)}
					</span>
				</span>
				<span className={cn(MEDIUM_UP_CLASS, "min-w-0")}>
					{statusReady ? (
						<ActivityCell activity={row.activity} now={now} />
					) : (
						<Pending />
					)}
				</span>
				<span className="flex w-full min-w-0 flex-col items-start gap-1">
					<WaitLabel
						waitingOn={row.waitingOn}
						lastAgentEventAt={row.lastAgentEventAt}
						now={now}
					/>
					{(showAnswer || showPlan || needsYou) && (
						<span className="-ml-1.5 flex flex-wrap items-center gap-x-1">
							{showAnswer && (
								<button
									type="button"
									onClick={(event) => {
										event.stopPropagation();
										focusQuestionCard(row.workspaceId);
									}}
									className="shrink-0 rounded-md px-1.5 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
								>
									<Trans>Answer</Trans>
								</button>
							)}
							{showPlan && plan && (
								<button
									type="button"
									onClick={(event) => {
										event.stopPropagation();
										actions.openPlan(row.workspaceId, plan);
									}}
									className="shrink-0 rounded-md px-1.5 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
								>
									<Trans>Plan</Trans>
								</button>
							)}
							{needsYou && (
								<button
									type="button"
									onClick={(event) => {
										event.stopPropagation();
										actions.openTerminal(row.workspaceId, row.agentTerminalId);
									}}
									className="shrink-0 rounded-md px-1.5 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
								>
									<Trans>Open</Trans>
								</button>
							)}
						</span>
					)}
				</span>
				<span className={WIDE_ONLY_CLASS}>
					{statusReady ? (
						<CheckBadges checks={row.checks} now={now} />
					) : (
						<Pending />
					)}
				</span>
				<span className={WIDE_ONLY_CLASS}>
					{statusReady ? <WorktreeCell worktree={row.worktree} /> : <Pending />}
				</span>
				<span className={cn(WIDE_ONLY_CLASS, "flex-wrap gap-1")}>
					{row.ports.length > 0 ? (
						row.ports.map((port) => (
							<PortButton key={`${port.hostId}:${port.port}`} port={port} />
						))
					) : (
						<span className="text-xs text-muted-foreground/70">
							<Trans>none</Trans>
						</span>
					)}
				</span>
				<button
					type="button"
					aria-expanded={open}
					aria-label={
						open
							? t({ message: `Hide details of ${row.name}` })
							: t({ message: `Show details of ${row.name}` })
					}
					onClick={(event) => {
						event.stopPropagation();
						onToggle();
					}}
					className="flex size-5 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
				>
					<LuChevronDown
						className={cn(
							"size-3.5 transition-transform",
							open && "rotate-180",
						)}
					/>
				</button>
			</div>
			{open && (
				<SessionDetail
					row={row}
					voorman={voorman}
					now={now}
					statusReady={statusReady}
					actions={actions}
				/>
			)}
		</div>
	);
}
