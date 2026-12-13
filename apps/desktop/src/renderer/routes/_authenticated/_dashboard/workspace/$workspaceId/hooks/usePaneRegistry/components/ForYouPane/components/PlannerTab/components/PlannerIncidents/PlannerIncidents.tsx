import { Trans, useLingui } from "@lingui/react/macro";
import { formatClockTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import type { PlannerBoardData } from "../../../../hooks/usePlannerBoard";
import { usePlannerReasonText } from "../../../../hooks/usePlannerReasonText";
import { ToneChip } from "../../../ToneChip";

interface PlannerIncidentsProps {
	data: Pick<
		PlannerBoardData,
		"simulation" | "incidents" | "checks" | "notifications"
	>;
	onMarkRead: (id: string) => void;
}

/**
 * Incidents and stuck checks are information. Only a concrete decision for the user is an
 * action, and in the simulation it carries the Simulation label.
 */
export function PlannerIncidents({ data, onMarkRead }: PlannerIncidentsProps) {
	const { t } = useLingui();
	const words = usePlannerReasonText();
	const incidents = data.incidents.filter((item) => item.state === "open");
	const stuck = data.checks.filter((item) => item.verdict.startsWith("stuck-"));
	const actions = data.notifications.filter(
		(item) => item.isAction && item.readAt === null,
	);
	if (incidents.length + stuck.length + actions.length === 0) return null;
	return (
		<div className="flex flex-col gap-2 border-t border-border px-4 py-3">
			{actions.map((action) => (
				<div key={action.id} className="flex flex-wrap items-center gap-2">
					<ToneChip tone="you">{t({ message: "Decision for you" })}</ToneChip>
					{data.simulation && (
						<ToneChip tone="paused">{t({ message: "Simulation" })}</ToneChip>
					)}
					<span className="min-w-0 flex-1">{words.notification(action)}</span>
					<Button
						size="xs"
						variant="ghost"
						onClick={() => onMarkRead(action.id)}
					>
						<Trans>Mark as read</Trans>
					</Button>
				</div>
			))}
			{incidents.map((incident) => {
				const step = incident.failingStep;
				const numbers = incident.numbers.map((n) => `#${n}`).join(" ");
				const since = formatClockTime(incident.openedAt);
				return (
					<div key={incident.id} className="flex flex-col gap-1">
						<div className="flex flex-wrap items-center gap-2">
							<ToneChip tone="info">{t({ message: "Incident" })}</ToneChip>
							<span>
								{t({
									message: `Step ${step} fails in ${numbers} since ${since}; cause unknown`,
								})}
							</span>
							<span className="text-muted-foreground">
								{incident.diagnosis === "started"
									? t({ message: "one diagnosis handed out" })
									: incident.diagnosis === "read-only"
										? t({ message: "no diagnosis in read-only" })
										: incident.diagnosis === "emergency-stop"
											? t({ message: "no diagnosis during the emergency stop" })
											: t({ message: "no diagnosis yet" })}
							</span>
						</div>
						<code
							className="block truncate rounded bg-muted px-2 py-1 text-[12px]"
							title={incident.data.errorSignature}
						>
							{incident.data.errorSignature}
						</code>
					</div>
				);
			})}
			{stuck.map((check) => {
				const minutes = Math.round((check.waitedMs ?? 0) / 60_000);
				const number = check.number;
				const project = check.projectId;
				return (
					<div
						key={`${check.projectId}/${check.number}`}
						className="flex flex-wrap items-center gap-2"
					>
						<ToneChip tone="busy">{words.verdict(check.verdict)}</ToneChip>
						<span>
							{t({
								message: `#${number} in ${project}, for ${minutes} minutes`,
							})}
						</span>
					</div>
				);
			})}
		</div>
	);
}
