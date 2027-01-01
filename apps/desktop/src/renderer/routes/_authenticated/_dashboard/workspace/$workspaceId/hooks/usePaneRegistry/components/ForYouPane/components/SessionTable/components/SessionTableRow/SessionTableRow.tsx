import { Trans, useLingui } from "@lingui/react/macro";
import { formatElapsed } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { LuChevronDown, LuSquareTerminal } from "react-icons/lu";
import { SessionDetail } from "../../../../../SessionsPane/components/SessionDetail";
import {
	SessionTabChip,
	type TabLook,
} from "../../../../../SessionsPane/components/SessionTabChip";
import type { SessionActions } from "../../../../../SessionsPane/hooks/useSessionActions";
import type { SessionRow } from "../../../../../SessionsPane/utils/deriveSessionRows";
import { isVoormanAlive } from "../../../../../SessionsPane/utils/isVoormanAlive";
import { toneChipClass } from "../../../../../SessionsPane/utils/sessionTone";
import { SessionStatusCell } from "../SessionStatusCell";

interface SessionTableRowProps {
	row: SessionRow;
	voorman: SessionRow | null;
	isVoorman: boolean;
	now: number;
	statusReady: boolean;
	open: boolean;
	onToggle: () => void;
	actions: SessionActions;
	onAnswer: () => void;
	look: TabLook | null;
}

/** One session as a row: its tab, the plan and phase it works on, what it waits on, and a way in. */
export function SessionTableRow({
	row,
	voorman,
	isVoorman,
	now,
	statusReady,
	open,
	onToggle,
	actions,
	onAnswer,
	look,
}: SessionTableRowProps) {
	const { t } = useLingui();
	const activity =
		row.activity && !row.activity.unreadable ? row.activity : null;
	const plan = activity?.plan ?? null;
	const phase = activity?.phase ?? null;
	const phaseText = phase
		? phase.name
			? t({ message: `phase ${phase.current} · ${phase.name}` })
			: t({ message: `phase ${phase.current}` })
		: null;
	const alive = isVoorman && isVoormanAlive(row, now);
	return (
		<div
			className={cn(
				"border-b border-border last:border-b-0",
				open && "bg-accent/40",
				row.waitingOn.kind === "failed" &&
					"bg-destructive/5 shadow-[inset_3px_0_0_var(--destructive)]",
			)}
		>
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: the chevron button is the keyboard control for the same toggle */}
			{/* biome-ignore lint/a11y/noStaticElementInteractions: see above */}
			<div
				onClick={onToggle}
				className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1.5 px-4 py-2.5 transition-colors hover:bg-accent/40 @3xl:grid-cols-[minmax(170px,1fr)_minmax(170px,1fr)_minmax(220px,1.4fr)_auto]"
			>
				<span className="order-1 flex min-w-0 @3xl:order-none">
					<SessionTabChip
						name={row.name}
						look={look}
						working={row.agentStatus === "working"}
						className="font-semibold"
					/>
				</span>
				<span className="order-3 col-span-full flex min-w-0 flex-col @3xl:order-none @3xl:col-span-1">
					{isVoorman ? (
						<span className="truncate text-muted-foreground">
							<Trans>all plans</Trans>
						</span>
					) : plan ? (
						<>
							<button
								type="button"
								onClick={(event) => {
									event.stopPropagation();
									actions.openPlan(row.workspaceId, plan);
								}}
								className="w-fit max-w-full truncate rounded text-left font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
							>
								{plan}
							</button>
							{phaseText && (
								<span className="truncate text-xs text-muted-foreground">
									{phaseText}
								</span>
							)}
						</>
					) : (
						<span className="truncate font-mono text-[11px] text-muted-foreground">
							{row.branch}
						</span>
					)}
				</span>
				<span className="order-4 col-span-full min-w-0 @3xl:order-none @3xl:col-span-1">
					{isVoorman ? (
						<span className="flex min-w-0 items-center gap-2">
							<span
								className={toneChipClass(
									alive ? "busy" : "mute",
									alive ? "shrink-0" : "shrink-0 border-dashed",
								)}
							>
								{alive ? (
									<>
										<span className="size-1.5 shrink-0 rounded-full bg-current" />
										<Trans>Working</Trans>
									</>
								) : activity ? (
									t({
										message: `Quiet for ${formatElapsed(Date.parse(activity.updatedAt), now)}`,
									})
								) : (
									<Trans>Quiet</Trans>
								)}
							</span>
							{activity?.step && (
								<span className="min-w-0 truncate text-[12.5px] text-muted-foreground">
									{activity.step}
								</span>
							)}
						</span>
					) : (
						<SessionStatusCell
							row={row}
							now={now}
							statusReady={statusReady}
							onAnswer={onAnswer}
						/>
					)}
				</span>
				<span className="order-2 flex items-center justify-end gap-0.5 @3xl:order-none">
					{row.agentTerminalId && (
						<Button
							variant="ghost"
							size="xs"
							onClick={(event) => {
								event.stopPropagation();
								actions.openTerminal(row.workspaceId, row.agentTerminalId);
							}}
						>
							<LuSquareTerminal />
							<Trans>Open</Trans>
						</Button>
					)}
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
				</span>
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
