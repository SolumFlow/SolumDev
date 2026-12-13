import { Trans, useLingui } from "@lingui/react/macro";
import { formatClockTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import type { ReactNode } from "react";
import type {
	PlannerBoardData,
	PlannerCommandInput,
	PlannerPhase,
} from "../../../../hooks/usePlannerBoard";
import { usePlannerReasonText } from "../../../../hooks/usePlannerReasonText";
import { ConfirmInRow } from "../ConfirmInRow";

interface PlannerPhaseDetailProps {
	phase: PlannerPhase;
	data: PlannerBoardData;
	busy: boolean;
	onCommand: (command: PlannerCommandInput) => void;
	onOpenPlan?: () => void;
}

function Line({ label, children }: { label: ReactNode; children: ReactNode }) {
	return (
		<div className="grid grid-cols-[minmax(7rem,auto)_minmax(0,1fr)] gap-x-3">
			<dt className="text-muted-foreground">{label}</dt>
			<dd className="m-0 min-w-0 [overflow-wrap:anywhere]">{children}</dd>
		</div>
	);
}

/** Why the phase is where it is, on what evidence, what comes next, and what the voorman would do. */
export function PlannerPhaseDetail({
	phase,
	data,
	busy,
	onCommand,
	onOpenPlan,
}: PlannerPhaseDetailProps) {
	const { t } = useLingui();
	const words = usePlannerReasonText();
	const planKey = `${phase.projectId}/${phase.planId}`;
	const prioritized = data.controls.priorities.some(
		(item) => item.key === phase.key,
	);
	const paused = data.controls.pausedPlans.includes(planKey);
	const reservation = data.reservations.find((item) => item.key === phase.key);
	const comparison = data.projects.find(
		(item) => item.projectId === phase.projectId,
	)?.comparison;
	const measured = phase.measuredAt ? formatClockTime(phase.measuredAt) : null;
	const source = phase.source;
	const watches = data.mode === "read-only";
	const next =
		watches &&
		(phase.nextAction === "register-assignment" ||
			phase.nextAction === "link-existing-work")
			? t({ message: "You start it; the planner starts nothing in this mode" })
			: words.nextAction(phase.nextAction);
	const owner = ((): string => {
		switch (phase.owner) {
			case "auto":
				return t({ message: "the planner" });
			case "manual":
				return t({ message: "started by hand" });
			case "unknown":
				return t({ message: "not known" });
			default:
				return t({ message: "nobody yet" });
		}
	})();
	const nextCheck = formatClockTime(phase.nextCheckAt);
	const wouldBe = phase.wouldBe ? words.decision(phase.wouldBe) : null;
	const legacy = comparison?.legacyCandidate ?? null;
	const legacyReason = comparison?.legacyReason ?? null;
	const plan = phase.planId;
	const phaseId = phase.phaseId;
	return (
		<section
			aria-label={t({ message: `Phase ${phaseId} of plan ${plan}` })}
			className="flex flex-col gap-3 py-3 pr-4 pl-[56px]"
		>
			<dl className="m-0 flex flex-col gap-1.5">
				<Line label={<Trans>Why</Trans>}>{words.reason(phase.reason)}</Line>
				{wouldBe && (
					<Line label={<Trans>Without the hold</Trans>}>{wouldBe}</Line>
				)}
				<Line label={<Trans>Evidence</Trans>}>
					{measured
						? t({ message: `${source}, measured at ${measured}` })
						: source}
				</Line>
				{next && <Line label={<Trans>Next</Trans>}>{next}</Line>}
				<Line label={<Trans>Owner</Trans>}>{owner}</Line>
				<Line label={<Trans>Next check</Trans>}>{nextCheck}</Line>
				{phase.previous && (
					<Line label={<Trans>Before this</Trans>}>
						{words.decision(phase.previous.decision)}:{" "}
						{words.reason(phase.previous.reason)}
					</Line>
				)}
				{comparison && (
					<Line label={<Trans>Voorman</Trans>}>
						{legacy
							? t({ message: `would pick ${legacy} (${legacyReason})` })
							: t({ message: `picks nothing (${legacyReason})` })}
						{comparison.decisiveRule && (
							<span className="block text-muted-foreground">
								{t({ message: "Deciding rule:" })}{" "}
								{words.reason(comparison.decisiveRule)}
							</span>
						)}
					</Line>
				)}
			</dl>
			<div className="flex flex-wrap items-center gap-2">
				<Button
					size="xs"
					variant="outline"
					disabled={busy}
					onClick={() =>
						onCommand(
							prioritized
								? { kind: "priority-withdraw", phaseKey: phase.key }
								: { kind: "priority-give", phaseKey: phase.key },
						)
					}
				>
					{prioritized ? (
						<Trans>Withdraw priority</Trans>
					) : (
						<Trans>Give priority</Trans>
					)}
				</Button>
				<Button
					size="xs"
					variant="outline"
					disabled={busy}
					onClick={() =>
						onCommand(
							paused
								? { kind: "plan-resume", planKey }
								: { kind: "plan-pause", planKey },
						)
					}
				>
					{paused ? <Trans>Resume plan</Trans> : <Trans>Pause plan</Trans>}
				</Button>
				{onOpenPlan && (
					<Button size="xs" variant="ghost" onClick={onOpenPlan}>
						<Trans>Open plan</Trans>
					</Button>
				)}
				{reservation && (
					<ConfirmInRow
						disabled={busy}
						label={<Trans>Release reservation</Trans>}
						confirmLabel={<Trans>Release it</Trans>}
						onConfirm={() =>
							onCommand({
								kind: "reservation-release",
								phaseKey: phase.key,
								confirmed: true,
							})
						}
					/>
				)}
			</div>
		</section>
	);
}
