import { useLingui } from "@lingui/react/macro";
import { formatClockTime } from "@superset/i18n/format";
import type { PlannerBoardData } from "../../../../hooks/usePlannerBoard";
import { usePlannerReasonText } from "../../../../hooks/usePlannerReasonText";
import { ToneChip } from "../../../ToneChip";

interface PlannerStripProps {
	data: PlannerBoardData;
}

/** Places, freshness and the mode in one line, with a warning for each reason not to trust it. */
export function PlannerStrip({ data }: PlannerStripProps) {
	const { t } = useLingui();
	const words = usePlannerReasonText();
	const slots = data.rounds.slots;
	const lastOk = data.rounds.lastOkAt
		? formatClockTime(data.rounds.lastOkAt)
		: null;
	const used = slots?.used ?? 0;
	const most = slots?.most ?? 0;
	const free = slots?.free ?? 0;
	const warnings: { key: string; text: string }[] = [];
	if (!data.coordinator?.running) {
		const at = data.coordinator
			? formatClockTime(data.coordinator.heartbeatAt)
			: null;
		warnings.push({
			key: "coordinator",
			text: at
				? t({ message: `The coordinator is not running; last heartbeat ${at}` })
				: t({ message: "The coordinator has not run yet" }),
		});
	}
	if (data.schema && data.schema.fit !== "ok") {
		const found = data.schema.found ?? 0;
		const expected = data.schema.expected;
		warnings.push({
			key: "schema",
			text: t({
				message: `The planner database has version ${found}; this build needs ${expected}`,
			}),
		});
	}
	for (const project of data.projects) {
		const problem = project.problem ?? project.problems[0] ?? null;
		if (!problem) continue;
		const name = project.projectId;
		const at = project.measuredAt ? formatClockTime(project.measuredAt) : null;
		const code = words.problem(problem.code);
		warnings.push({
			key: `source-${name}`,
			text: at
				? t({ message: `${name}: ${code}, measured at ${at}` })
				: t({ message: `${name}: ${code}` }),
		});
	}
	if (data.watchdog?.state === "alarm") {
		const since = data.watchdog.since
			? formatClockTime(data.watchdog.since)
			: "?";
		const missed = data.watchdog.missedRounds;
		warnings.push({
			key: "watchdog",
			text: t({
				message: `Watchdog alarm since ${since}: ${missed} rounds without a heartbeat`,
			}),
		});
	}
	if (data.controls.emergencyStop) {
		warnings.push({
			key: "stop",
			text: t({ message: "Emergency stop is on: nothing new is handed out" }),
		});
	}
	return (
		<div className="flex flex-col gap-2 px-4 py-3">
			<div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
				{data.simulation ? (
					<ToneChip tone="paused">{t({ message: "Simulation" })}</ToneChip>
				) : (
					<ToneChip tone="mute">{t({ message: "Read-only" })}</ToneChip>
				)}
				{slots ? (
					<ToneChip tone={free > 0 ? "ok" : "busy"}>
						{t({ message: `${used} of ${most} places used · ${free} free` })}
					</ToneChip>
				) : (
					<ToneChip tone="mute" dashed dot={false}>
						{t({ message: "No round finished yet" })}
					</ToneChip>
				)}
				{slots?.finishPlaceHeld && (
					<ToneChip tone="info" dot={false}>
						{t({ message: "one place kept for finishing" })}
					</ToneChip>
				)}
				{data.controls.newStartsPaused && (
					<ToneChip tone="paused">
						{t({ message: "new starts paused" })}
					</ToneChip>
				)}
				{lastOk && (
					<span className="text-muted-foreground">
						{t({ message: `Last good round ${lastOk}` })}
					</span>
				)}
			</div>
			{warnings.length > 0 && (
				<ul
					aria-label={t({ message: "Warnings" })}
					className="m-0 flex list-none flex-col gap-1 p-0"
				>
					{warnings.map((warning) => (
						<li key={warning.key}>
							<ToneChip
								tone="bad"
								wrap
								className="h-auto min-h-[22px] whitespace-normal py-0.5"
							>
								{warning.text}
							</ToneChip>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
