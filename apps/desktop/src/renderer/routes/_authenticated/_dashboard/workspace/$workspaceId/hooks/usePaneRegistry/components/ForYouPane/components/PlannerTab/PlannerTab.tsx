import { useLingui } from "@lingui/react/macro";
import { formatClockTime } from "@superset/i18n/format";
import { type ReactNode, useMemo, useState } from "react";
import type { TabLook } from "../../../SessionsPane/components/SessionTabChip";
import type { SessionActions } from "../../../SessionsPane/hooks/useSessionActions";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import type { PlanCommands } from "../../hooks/usePlanCommands";
import type {
	PlannerBoardControls,
	PlannerBoardState,
	PlannerCommandInput,
} from "../../hooks/usePlannerBoard";
import { plannerProjectsOf, startsNow } from "../../utils/plannerLists";
import {
	offersPlanStart,
	type PlannerOverview,
	type PlannerRow,
} from "../../utils/plannerOverview";
import { PlannerConditionNotice } from "./components/PlannerConditionNotice";
import { PlannerFooter } from "./components/PlannerFooter";
import { PlannerIncidents } from "./components/PlannerIncidents";
import { PlannerModeLine } from "./components/PlannerModeLine";
import { PlannerNowList } from "./components/PlannerNowList";
import { PlannerOffCard } from "./components/PlannerOffCard";
import { PlannerPhaseRow } from "./components/PlannerPhaseRow";
import { PlannerQueue } from "./components/PlannerQueue";
import { PlannerRowAction } from "./components/PlannerRowAction";
import { PlannerUnattended } from "./components/PlannerUnattended";
import { PlannerUnavailable } from "./components/PlannerUnavailable";

export interface PlannerTabProps {
	board: PlannerBoardState;
	overview: PlannerOverview;
	controls: PlannerBoardControls;
	commands: PlanCommands;
	actions: SessionActions;
	lookOf: (row: SessionRow) => TabLook | null;
	now: number;
	projectId: string | null;
	/** What just happened, shown under the lists. */
	recent: ReactNode;
	onOpenPlan: (planKey: string) => void;
	onShowChecks: () => void;
}

/**
 * What runs now and what comes next. Running now is the app's own: sessions and
 * checks. The planner adds the order and the reason, and starts nothing itself.
 */
export function PlannerTab({
	board,
	overview,
	controls,
	commands,
	actions,
	lookOf,
	now,
	projectId,
	recent,
	onOpenPlan,
	onShowChecks,
}: PlannerTabProps) {
	const { t } = useLingui();
	const [openRow, setOpenRow] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const { lists } = overview;
	const off = board.kind === "ready" && board.data.mode === "off";

	const send = async (command: PlannerCommandInput) => {
		setBusy(true);
		await controls.command(command);
		setBusy(false);
	};
	const watched = useMemo(() => {
		if (!lists) return null;
		const projects = plannerProjectsOf(lists.data, projectId);
		const shown = new Set(lists.causes.map((cause) => cause.id));
		const mine = (item: { projectId: string }) => projects.has(item.projectId);
		return {
			simulation: lists.data.simulation,
			incidents: lists.data.incidents.filter(
				(incident) => mine(incident) && !shown.has(incident.id),
			),
			checks: lists.data.checks.filter(mine),
			notifications: lists.data.notifications.filter(mine),
		};
	}, [lists, projectId]);

	const nowList = (
		<PlannerNowList
			items={overview.now}
			rounds={lists?.data.rounds ?? null}
			below={
				!lists || !lists.linked
					? "off"
					: lists.hold
						? "held"
						: lists.startable > 0
							? "can-start"
							: "cannot-start"
			}
			now={now}
			actions={actions}
			lookOf={lookOf}
			onOpenPlan={onOpenPlan}
			onShowChecks={onShowChecks}
		/>
	);

	if (board.kind !== "ready") {
		return (
			<div className="flex flex-col gap-3.5">
				{nowList}
				<PlannerUnavailable state={board} onRetry={controls.retry} />
				{recent}
			</div>
		);
	}
	if (off || !lists || !watched) {
		return (
			<div className="flex flex-col gap-3.5">
				{nowList}
				<PlannerOffCard onTurnOn={() => controls.setMode("read-only")} />
				{recent}
			</div>
		);
	}

	const { data, condition, hold } = lists;
	const silent = condition?.kind === "silent";
	const lookedAt = data.rounds.lastOkAt ?? data.rounds.lastAt;
	const orderOf = lookedAt ? formatClockTime(lookedAt) : null;
	const lead = lists.queue.find(
		(item) => startsNow(item.phase) && offersPlanStart(item),
	);
	const row = (item: PlannerRow, position?: number) => {
		const planKey = item.entry?.model.plan.key;
		return (
			<PlannerPhaseRow
				key={item.phase.key}
				row={item}
				data={data}
				position={position}
				grouped={position === undefined}
				action={
					<PlannerRowAction
						row={item}
						hold={hold}
						lead={item === lead}
						grouped={position === undefined}
						busy={busy}
						onCommand={(command) => void send(command)}
						commands={commands}
						actions={actions}
						now={now}
						onOpenPlan={planKey ? () => onOpenPlan(planKey) : undefined}
					/>
				}
				open={openRow === item.phase.key}
				onToggle={() =>
					setOpenRow(openRow === item.phase.key ? null : item.phase.key)
				}
				busy={busy}
				onCommand={(command) => void send(command)}
				onOpenPlan={onOpenPlan}
			/>
		);
	};

	return (
		<div className="flex flex-col gap-3.5">
			<PlannerModeLine data={data} silent={silent} />
			<PlannerConditionNotice
				lists={lists}
				unreachable={!!board.unreachable}
				busy={busy}
				onRestart={controls.restart}
				onCommand={(command) => void send(command)}
				onEmergencyStopOff={() => void controls.emergencyStop(false)}
				onRetry={controls.retry}
				onShowChecks={onShowChecks}
			/>
			{nowList}
			{lists.linked && (
				<div className={hold ? "opacity-70" : undefined}>
					<PlannerQueue
						rows={lists.queue}
						shared={
							lists.causes.length > 0
								? { count: lists.sharedNumbers.length, onShow: onShowChecks }
								: undefined
						}
						later={lists.later}
						aside={
							hold && orderOf
								? t({ message: `order of ${orderOf}` })
								: t({ message: "in this order" })
						}
						renderRow={row}
					>
						<PlannerUnattended
							groups={lists.unattended}
							renderRow={(item) => row(item)}
						/>
						<PlannerIncidents
							data={watched}
							onMarkRead={(id) => void controls.markRead(id)}
						/>
					</PlannerQueue>
				</div>
			)}
			{recent}
			<PlannerFooter
				lists={lists}
				busy={busy}
				onCommand={(command) => void send(command)}
				onTurnOff={() => controls.setMode("off")}
			/>
		</div>
	);
}
