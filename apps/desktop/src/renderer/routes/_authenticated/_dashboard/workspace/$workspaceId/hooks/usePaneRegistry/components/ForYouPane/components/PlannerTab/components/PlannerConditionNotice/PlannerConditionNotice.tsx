import { useLingui } from "@lingui/react/macro";
import {
	formatClockTime,
	formatList,
	formatRelativeTime,
} from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { useState } from "react";
import type {
	PlannerCommandInput,
	PlannerModeAnswer,
} from "../../../../hooks/usePlannerBoard";
import { usePlannerReasonText } from "../../../../hooks/usePlannerReasonText";
import type { PlannerOverviewLists } from "../../../../utils/plannerOverview";
import { usePlannerModeRefusal } from "../../hooks/usePlannerModeRefusal";
import { PlannerConditionBanner } from "./components/PlannerConditionBanner";

interface PlannerConditionNoticeProps {
	lists: PlannerOverviewLists;
	/** The host did not answer the last read. */
	unreachable: boolean;
	busy: boolean;
	onRestart: () => Promise<PlannerModeAnswer>;
	onCommand: (command: PlannerCommandInput) => void;
	onEmergencyStopOff: () => void;
	onRetry: () => void;
	onShowChecks: () => void;
}

const clock = (at: number | null) => (at === null ? null : formatClockTime(at));

/** The one thing that makes the lists below less than certain, worst first, with what to do about it. */
export function PlannerConditionNotice({
	lists,
	unreachable,
	busy,
	onRestart,
	onCommand,
	onEmergencyStopOff,
	onRetry,
	onShowChecks,
}: PlannerConditionNoticeProps) {
	const { t } = useLingui();
	const words = usePlannerReasonText();
	const refusalOf = usePlannerModeRefusal();
	const [restarting, setRestarting] = useState(false);
	const [answer, setAnswer] = useState<PlannerModeAnswer | null>(null);
	const { data, condition } = lists;
	const lookedAt = clock(data.rounds.lastOkAt ?? data.rounds.lastAt);

	if (unreachable) {
		return (
			<PlannerConditionBanner
				tone="warn"
				title={t({ message: "The app gets no answer from the host service." })}
				action={
					<Button size="sm" variant="outline" onClick={onRetry}>
						{t({ message: "Try again" })}
					</Button>
				}
			>
				{lookedAt
					? t({
							message: `This is the planner as it was at ${lookedAt}. No row offers a start until it answers again.`,
						})
					: t({ message: "No row offers a start until it answers again." })}
			</PlannerConditionBanner>
		);
	}
	if (!lists.linked) {
		const names = formatList(data.projectIds);
		return (
			<PlannerConditionBanner
				tone="warn"
				title={t({ message: "The planner does not read this project." })}
			>
				{data.projectIds.length > 0
					? t({
							message: `It reads ${names}. Running now still shows what this project does.`,
						})
					: t({
							message:
								"It reads no project on this Mac. Running now still shows what this project does.",
						})}
			</PlannerConditionBanner>
		);
	}
	switch (condition?.kind) {
		case "silent": {
			const since = clock(condition.since);
			const refusal = refusalOf(answer);
			return (
				<PlannerConditionBanner
					tone="stop"
					title={
						since
							? t({ message: `The planner has done nothing since ${since}.` })
							: t({ message: "The planner does nothing." })
					}
					action={
						!data.simulation && (
							<Button
								size="sm"
								disabled={restarting}
								onClick={async () => {
									setRestarting(true);
									setAnswer(null);
									setAnswer(await onRestart());
									setRestarting(false);
								}}
							>
								{t({ message: "Restart the planner" })}
							</Button>
						)
					}
				>
					{refusal ??
						t({
							message:
								"The order under Next may be old. Running now is right: that comes straight from the sessions and the checks.",
						})}
				</PlannerConditionBanner>
			);
		}
		case "schema": {
			const found = condition.found ?? "?";
			const expected = condition.expected;
			return (
				<PlannerConditionBanner
					tone="stop"
					title={t({
						message: "The planner's database is from another version.",
					})}
				>
					{t({
						message: `It has version ${found} and this build reads version ${expected}. The planner stands still until the two match; the order below is from before.`,
					})}
				</PlannerConditionBanner>
			);
		}
		case "behind": {
			if (condition.problem) {
				const problem = condition.problem;
				return (
					<PlannerConditionBanner
						tone="stop"
						title={t({ message: "The planner could not start." })}
					>
						{t({
							message: `It said: ${problem}. The order below is from before, so no row offers a start.`,
						})}
					</PlannerConditionBanner>
				);
			}
			const last =
				condition.lastOkAt === null
					? null
					: formatRelativeTime(condition.lastOkAt, data.readAt);
			return (
				<PlannerConditionBanner
					tone="warn"
					title={t({ message: "The planner has no fresh order yet." })}
				>
					{last
						? t({
								message: `Its last complete round was ${last}. Until the next one is done, no row offers a start. What runs already goes on.`,
							})
						: t({
								message:
									"It has not finished a first round. The order comes when it has.",
							})}
				</PlannerConditionBanner>
			);
		}
		case "untrusted": {
			const project = condition.projectId;
			const folder = t({ message: `folder of ${project}` });
			return (
				<PlannerConditionBanner
					tone="warn"
					title={t({
						message:
							"You have not trusted this version of the project's planning script.",
					})}
				>
					{t({
						message:
							"The planner reads a project by running its script, and it runs only a version you trusted. Until then it reads nothing here and sets no order. To trust it, run this in a terminal of this app, in packages/host-service of a Paradev checkout. It shows the version and writes nothing until you type yes.",
					})}
					<code className="mt-1.5 block select-all rounded bg-muted px-2 py-1 text-[12px] text-foreground [overflow-wrap:anywhere]">
						bun run planner:trust {project} --repo &lt;{folder}&gt;
					</code>
				</PlannerConditionBanner>
			);
		}
		case "old-data": {
			const measured = clock(condition.measuredAt);
			const problem = words.problem(condition.code);
			return (
				<PlannerConditionBanner
					tone="warn"
					title={
						measured
							? t({ message: `The data of this project is from ${measured}.` })
							: t({ message: "The planner has no data of this project." })
					}
					action={
						<Button
							size="sm"
							variant="outline"
							disabled={busy}
							onClick={() => onCommand({ kind: "reassess" })}
						>
							{t({ message: "Look again now" })}
						</Button>
					}
				>
					{t({
						message: `The last read failed: ${problem}. Until the data is fresh, no row offers a start. What runs already goes on.`,
					})}
				</PlannerConditionBanner>
			);
		}
		default:
			break;
	}
	if (lists.causes.length > 0) {
		const sharedCount = lists.sharedNumbers.length;
		return (
			<PlannerConditionBanner
				tone="stop"
				title={t({
					message: `${sharedCount} pull requests are red for the same cause.`,
				})}
				action={
					<Button size="sm" variant="outline" onClick={onShowChecks}>
						{t({ message: `Show the ${sharedCount}` })}
					</Button>
				}
			>
				{t({
					message:
						"The planner waits for the one repair and queues no repair for each of them.",
				})}
			</PlannerConditionBanner>
		);
	}
	if (condition?.kind === "emergency-stop") {
		return (
			<PlannerConditionBanner
				tone="stop"
				title={t({ message: "The emergency stop is on." })}
				action={
					<Button
						size="sm"
						variant="outline"
						disabled={busy}
						onClick={onEmergencyStopOff}
					>
						{t({ message: "Turn the emergency stop off" })}
					</Button>
				}
			>
				{t({
					message:
						"The planner holds back everything that has yet to start. Sessions that work already finish their step.",
				})}
			</PlannerConditionBanner>
		);
	}
	if (condition?.kind === "starts-paused") {
		return (
			<PlannerConditionBanner
				tone="warn"
				title={t({ message: "New starts are paused." })}
				action={
					<Button
						size="sm"
						variant="outline"
						disabled={busy}
						onClick={() => onCommand({ kind: "new-starts-resume" })}
					>
						{t({ message: "Resume new starts" })}
					</Button>
				}
			>
				{t({
					message:
						"The planner still sets the order, but marks nothing as ready to start.",
				})}
			</PlannerConditionBanner>
		);
	}
	return null;
}
