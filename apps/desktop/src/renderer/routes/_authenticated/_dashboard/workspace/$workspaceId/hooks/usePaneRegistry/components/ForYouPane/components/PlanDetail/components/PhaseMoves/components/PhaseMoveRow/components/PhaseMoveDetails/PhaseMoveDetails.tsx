import { useLingui } from "@lingui/react/macro";
import {
	formatClockTime,
	formatCompactRelativeTime,
} from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import type { ReactNode } from "react";
import { LuCircleX } from "react-icons/lu";
import {
	SessionTabChip,
	type TabLook,
} from "../../../../../../../../../SessionsPane/components/SessionTabChip";
import { useDescribeCheck } from "../../../../../../../../../SessionsPane/hooks/useDescribeCheck";
import type { SessionRow } from "../../../../../../../../../SessionsPane/utils/deriveSessionRows";
import { usePhaseStatusText } from "../../../../../../../../hooks/usePhaseStatusText";
import { usePullRequestActions } from "../../../../../../../../providers/PullRequestActionsProvider";
import type { MergeState } from "../../../../../../../../utils/mergeState";
import type { RepairState } from "../../../../../../../../utils/repairState";
import { MergeControls } from "../../../../../../../PullRequestLine/components/MergeControls";
import { RepairControls } from "../../../../../../../PullRequestLine/components/RepairControls";
import type { PhaseMoveItem } from "../../../../PhaseMoves";

interface PhaseMoveDetailsProps {
	item: PhaseMoveItem;
	repair: RepairState | null;
	merge: MergeState | null;
	now: number;
	lookOf: (row: SessionRow) => TabLook | null;
}

function Heading({ children }: { children: ReactNode }) {
	return (
		<h4 className="m-0 mb-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground/80">
			{children}
		</h4>
	);
}

/** An opened phase: what was red and why, what the voorman checks before a merge, its sessions and what happened. */
export function PhaseMoveDetails({
	item,
	repair,
	merge,
	now,
	lookOf,
}: PhaseMoveDetailsProps) {
	const { t } = useLingui();
	const text = usePhaseStatusText();
	const prActions = usePullRequestActions();
	const describeCheck = useDescribeCheck(now);
	const { move, rows } = item;
	const pr = move.pr;
	const openLog = prActions?.openLog ?? null;
	const failures = pr?.failures ?? [];
	const red = failures[0] ?? null;
	const redLabel = red?.task ?? red?.name ?? "";
	const redAt = red?.at ?? null;
	const history = [
		...failures.flatMap((failure) =>
			failure.at === null
				? []
				: [
						{
							at: failure.at,
							text: t({ message: `${failure.task ?? failure.name} red` }),
						},
					],
		),
		...(pr?.history ?? []).map((entry) => ({
			at: entry.at,
			text: [
				`${entry.label} ${text.outcome[entry.outcome]}`,
				entry.failedStep,
				entry.commit?.slice(0, 7),
			]
				.filter(Boolean)
				.join(" · "),
		})),
	]
		.sort((a, b) => b.at - a.at)
		.slice(0, 6);
	const agentText = (row: SessionRow) => {
		if (!row.agentTerminalId) return t({ message: "closed" });
		if (row.agentStatus === "working") return t({ message: "working" });
		const at = row.lastAgentEventAt;
		return at !== null
			? t({ message: `quiet since ${formatClockTime(at)}` })
			: t({ message: "quiet" });
	};

	return (
		<div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-3.5 bg-muted/50 pt-1 pr-4 pb-3.5 pl-14 text-xs">
			{red && (
				<div className="col-span-full">
					<Heading>
						{redAt !== null
							? t({
									message: `What was red · ${redLabel}, ${formatClockTime(redAt)}`,
								})
							: t({ message: `What was red · ${redLabel}` })}
					</Heading>
					<div className="flex flex-col gap-2 rounded-lg border border-border bg-card px-3 py-2.5 text-[12.5px]">
						<ul className="m-0 flex list-none flex-col gap-0.5 p-0">
							{failures.map((failure, index) => (
								<li
									key={`${failure.source}:${failure.name}:${index}`}
									className="grid grid-cols-[16px_minmax(0,1fr)] items-start gap-2"
								>
									<LuCircleX className="mt-0.5 size-3.5 text-red-600 dark:text-red-400" />
									<span className="break-words [overflow-wrap:anywhere]">
										{text.failure(failure)}
									</span>
								</li>
							))}
						</ul>
						{red.cause && <p className="m-0">{red.cause}</p>}
						{openLog && red.logId && (
							<Button
								size="sm"
								variant="ghost"
								className="h-6 self-start px-2 text-xs text-muted-foreground"
								onClick={() => openLog(red.logId ?? "")}
							>
								{t({ message: "Full log" })}
							</Button>
						)}
						{pr && prActions && repair && (
							<RepairControls
								pr={pr}
								state={repair}
								actions={prActions}
								now={now}
								show="words"
							/>
						)}
					</div>
				</div>
			)}
			{pr && prActions && merge && merge.verdict.kind !== "unknown" && (
				<div className="col-span-full">
					<Heading>{t({ message: "Before the voorman merges" })}</Heading>
					<div className="rounded-lg border border-border bg-card px-3 py-2.5 text-[12.5px]">
						<MergeControls
							pr={pr}
							state={merge}
							actions={prActions}
							now={now}
							show="words"
						/>
					</div>
				</div>
			)}
			<div>
				<Heading>{t({ message: "Sessions" })}</Heading>
				{rows.length > 0 ? (
					<ul className="m-0 flex list-none flex-col gap-1 p-0">
						{rows.map((row) => (
							<li
								key={`${row.workspaceId}:${row.agentTerminalId}`}
								className="flex min-w-0 flex-col gap-0.5"
							>
								<span className="flex min-w-0 items-center gap-2">
									<SessionTabChip
										name={row.name}
										look={row.agentTerminalId ? lookOf(row) : { closed: true }}
										working={row.agentStatus === "working"}
									/>
									<span className="text-muted-foreground">
										{agentText(row)}
									</span>
								</span>
								{(Array.isArray(row.checks) ? row.checks : []).map((check) => (
									<span
										key={check.name}
										className={
											check.state === "failed"
												? "text-red-700 dark:text-red-400"
												: check.state === "passed"
													? "text-green-700 dark:text-green-400"
													: "text-sky-700 dark:text-sky-400"
										}
									>
										{describeCheck(check)}
									</span>
								))}
							</li>
						))}
					</ul>
				) : (
					<span className="text-muted-foreground">
						{move.kind === "not-started"
							? t({ message: "No session yet." })
							: t({ message: "No session any more." })}
					</span>
				)}
			</div>
			<div>
				<Heading>{t({ message: "What happened" })}</Heading>
				{history.length > 0 ? (
					<ul className="m-0 flex list-none flex-col gap-0.5 p-0">
						{history.map((entry) => (
							<li
								key={`${entry.at}:${entry.text}`}
								className="grid grid-cols-[72px_minmax(0,1fr)] gap-2"
							>
								<span className="tabular-nums text-muted-foreground/80">
									{formatCompactRelativeTime(Math.min(entry.at, now), now)}
								</span>
								<span className="break-words [overflow-wrap:anywhere]">
									{entry.text}
								</span>
							</li>
						))}
					</ul>
				) : (
					<span className="text-muted-foreground">
						{t({ message: "Nothing yet." })}
					</span>
				)}
			</div>
		</div>
	);
}
