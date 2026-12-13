import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { LuPlay, LuSquareTerminal } from "react-icons/lu";
import type { SessionActions } from "../../../../../SessionsPane/hooks/useSessionActions";
import type { PlanCommands } from "../../../../hooks/usePlanCommands";
import type { PlannerCommandInput } from "../../../../hooks/usePlannerBoard";
import { usePlannerReasonText } from "../../../../hooks/usePlannerReasonText";
import { usePullRequestActions } from "../../../../providers/PullRequestActionsProvider";
import {
	availablePlanCommands,
	PLAN_BUTTON_LABELS,
} from "../../../../utils/planCommands";
import { startsNow } from "../../../../utils/plannerLists";
import type { PlannerRow } from "../../../../utils/plannerOverview";
import { RepairControls } from "../../../PullRequestLine/components/RepairControls";
import { ToneChip } from "../../../ToneChip";

interface PlannerRowActionProps {
	row: PlannerRow;
	/** The order may be wrong: a row then offers no start. */
	hold: boolean;
	/** The first row that can start gets the filled button. */
	lead: boolean;
	/** Under a heading that already says what the row waits for. */
	grouped?: boolean;
	busy: boolean;
	onCommand: (command: PlannerCommandInput) => void;
	commands: PlanCommands;
	actions: SessionActions;
	now: number;
}

/**
 * The one thing a row offers. A start is the user's own, through the route the
 * plan list uses; the planner starts nothing. A row that waits says for what.
 */
export function PlannerRowAction({
	row,
	hold,
	lead,
	grouped = false,
	busy,
	onCommand,
	commands,
	actions,
	now,
}: PlannerRowActionProps) {
	const { t, i18n } = useLingui();
	const words = usePlannerReasonText();
	const pullRequests = usePullRequestActions();
	const { phase, entry, item } = row;
	const kind = item?.move.kind;
	const pr = item?.move.pr ?? null;
	const repair = pr && pullRequests ? pullRequests.stateOf(pr) : null;
	if (
		pr &&
		pullRequests &&
		repair &&
		(kind === "failed" || kind === "repaired" || kind === "unchecked-pr")
	) {
		return (
			<RepairControls
				pr={pr}
				state={repair}
				actions={pullRequests}
				now={now}
				show="primary"
			/>
		);
	}
	const live = item?.rows.find((session) => !!session.agentTerminalId);
	if (kind === "quiet" && live) {
		return (
			<Button
				size="sm"
				variant="ghost"
				className="h-6 px-2 text-xs text-muted-foreground"
				onClick={() =>
					actions.openTerminal(live.workspaceId, live.agentTerminalId)
				}
			>
				<LuSquareTerminal />
				{t({ message: "Open" })}
			</Button>
		);
	}
	if (startsNow(phase) || row.seen === "no-session") {
		if (hold) {
			return (
				<ToneChip tone="mute" dot={false}>
					{t({ message: "no start: the order is uncertain" })}
				</ToneChip>
			);
		}
		const buttons = entry
			? availablePlanCommands(entry.status, {
					marked: entry.marked,
					queued: entry.queued ?? false,
				})
			: null;
		const command =
			buttons?.primary === "continue"
				? "continue"
				: buttons?.primary === "start" || buttons?.others.includes("start")
					? "start"
					: null;
		if (entry && command) {
			return (
				<Button
					size="xs"
					variant={lead ? "default" : "outline"}
					disabled={commands.routeFor(command, entry).kind === "none"}
					onClick={() => void commands.press(command, entry)}
				>
					<LuPlay />
					{i18n._(PLAN_BUTTON_LABELS[command])}
				</Button>
			);
		}
		return startsNow(phase) ? (
			<ToneChip tone="ok">{t({ message: "can start" })}</ToneChip>
		) : null;
	}
	if (phase.nextAction === "resume-plan") {
		return (
			<Button
				size="xs"
				variant="outline"
				disabled={busy}
				onClick={() =>
					onCommand({
						kind: "plan-resume",
						planKey: `${phase.projectId}/${phase.planId}`,
					})
				}
			>
				{t({ message: "Resume plan" })}
			</Button>
		);
	}
	if (row.seen !== "planner" || grouped) return null;
	if (
		phase.nextAction === "release-emergency-stop" ||
		phase.nextAction === "resume-new-starts"
	) {
		return null;
	}
	const earlier =
		phase.reason.code === "depends-on-open-phase"
			? phase.reason.params.phase
			: null;
	const waitsFor =
		typeof earlier === "number" || typeof earlier === "string"
			? t({ message: `after phase ${earlier}` })
			: words.nextAction(phase.nextAction);
	return waitsFor ? (
		<ToneChip tone="mute" dot={false}>
			{waitsFor}
		</ToneChip>
	) : null;
}
