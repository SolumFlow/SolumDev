import { Trans, useLingui } from "@lingui/react/macro";
import {
	formatCompactRelativeTime,
	formatElapsed,
	formatList,
} from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { LuRefreshCw } from "react-icons/lu";
import { useDescribeCheck } from "../../../../../SessionsPane/hooks/useDescribeCheck";
import type { SessionActions } from "../../../../../SessionsPane/hooks/useSessionActions";
import type { SessionRow } from "../../../../../SessionsPane/utils/deriveSessionRows";
import type { AgentStart } from "../../../../utils/planRecipients";

interface RunningPhaseProps {
	rows: SessionRow[];
	agentOf: (row: SessionRow) => AgentStart | null;
	now: number;
	actions: SessionActions;
}

/** What runs for a phase now: the session, its step, what it needs, and its checks. */
export function RunningPhase({
	rows,
	agentOf,
	now,
	actions,
}: RunningPhaseProps) {
	const { t } = useLingui();
	const describeCheck = useDescribeCheck(now);
	const passedText = (name: string) => t({ message: `${name} passed` });
	const agentText = (row: SessionRow): string => {
		switch (row.agentStatus) {
			case "working":
				return t({ message: "working" });
			case "permission":
				return t({ message: "waiting on you" });
			case "failed":
				return t({ message: "stopped with an error" });
			default:
				return t({ message: "quiet" });
		}
	};
	return (
		<div className="mt-1.5 flex flex-col gap-2">
			{rows.map((row) => {
				const activity =
					row.activity && !row.activity.unreadable ? row.activity : null;
				const stepAt = activity?.updatedAt
					? Date.parse(activity.updatedAt)
					: Number.NaN;
				const stepTime = Number.isNaN(stepAt) ? null : stepAt;
				const checks = Array.isArray(row.checks) ? row.checks : [];
				const passed = checks.filter((check) => check.state === "passed");
				const open = checks.filter((check) => check.state !== "passed");
				const stale = open.find((check) => check.stale && check.since);
				const agent = agentOf(row);
				const openTerminal = () =>
					actions.openTerminal(row.workspaceId, row.agentTerminalId);
				return (
					<div
						key={row.workspaceId}
						className="flex flex-col gap-1 rounded-md border border-border bg-muted/30 px-2.5 py-2 text-xs"
					>
						<div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
							<button
								type="button"
								onClick={openTerminal}
								className="min-w-0 truncate font-medium underline decoration-border underline-offset-4 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
							>
								{row.name}
							</button>
							<span
								className={cn(
									"text-[11px]",
									row.agentStatus === "working"
										? "text-yellow-800 dark:text-yellow-300"
										: "text-muted-foreground",
								)}
							>
								{agentText(row)}
							</span>
						</div>
						{activity?.step && (
							<p className="m-0 break-words text-muted-foreground [overflow-wrap:anywhere]">
								{activity.step}
								{stepTime !== null && (
									<span className="whitespace-nowrap">
										{" · "}
										{formatCompactRelativeTime(Math.min(stepTime, now), now)}
									</span>
								)}
							</p>
						)}
						{activity?.needs && (
							<div className="flex items-start gap-2 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1.5">
								<p className="m-0 min-w-0 flex-1 break-words text-amber-800 dark:text-amber-300 [overflow-wrap:anywhere]">
									<span className="font-semibold">
										<Trans>Needs from you:</Trans>
									</span>{" "}
									{activity.needs}
								</p>
								<Button size="xs" variant="outline" onClick={openTerminal}>
									<Trans>Open</Trans>
								</Button>
							</div>
						)}
						{(open.length > 0 || passed.length > 0) && (
							<ul className="m-0 flex list-none flex-col gap-0.5 p-0">
								{open.map((check) => (
									<li
										key={check.name}
										className={cn(
											"break-words [overflow-wrap:anywhere]",
											check.state === "failed"
												? "text-destructive"
												: "text-sky-700 dark:text-sky-400",
										)}
									>
										{describeCheck(check)}
									</li>
								))}
								{passed.length > 0 && (
									<li className="text-green-700 dark:text-green-400">
										{passedText(formatList(passed.map((check) => check.name)))}
									</li>
								)}
							</ul>
						)}
						{stale?.since && row.agentTerminalId && agent && (
							<Button
								size="xs"
								variant="outline"
								className="self-start"
								onClick={() => {
									if (!row.agentTerminalId || !stale.since) return;
									const quietFor = formatElapsed(Date.parse(stale.since), now);
									void actions.sendMessage(
										{
											workspaceId: row.workspaceId,
											name: row.name,
											terminalId: row.agentTerminalId,
											agent,
										},
										t({
											message: `The check ${stale.name} has said running for ${quietFor} without word. Fetch its result and write the new state.`,
										}),
									);
								}}
							>
								<LuRefreshCw />
								<Trans>Fetch result</Trans>
							</Button>
						)}
					</div>
				);
			})}
		</div>
	);
}
