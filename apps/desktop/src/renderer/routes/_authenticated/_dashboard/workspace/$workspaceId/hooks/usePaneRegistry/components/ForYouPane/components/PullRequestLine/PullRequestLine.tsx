import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatRelativeTime } from "@superset/i18n/format";
import { cn } from "@superset/ui/utils";
import { usePhaseStatusText } from "../../hooks/usePhaseStatusText";
import { usePullRequestActions } from "../../providers/PullRequestActionsProvider";
import type { PullRequestStatus } from "../../utils/phaseStatus";
import { MergeControls } from "./components/MergeControls";
import { RepairControls } from "./components/RepairControls";

interface PullRequestLineProps {
	pr: PullRequestStatus;
	now: number;
	/** Shows which phases the PR serves, for a list at plan level. */
	showPhases?: boolean;
}

/** One PR: its stage, the checks on its current head, and each red result. */
export function PullRequestLine({
	pr,
	now,
	showPhases = false,
}: PullRequestLineProps) {
	const { t } = useLingui();
	const text = usePhaseStatusText();
	const actions = usePullRequestActions();
	const repair = actions?.stateOf(pr) ?? null;
	const merge =
		repair?.repair.kind !== "repairing" && pr.checks !== "failed"
			? (actions?.mergeOf(pr) ?? null)
			: null;
	const openLog = actions?.openLog ?? null;
	const number = pr.number;
	const list = pr.phases.join(", ");
	const phases =
		showPhases && pr.phases.length > 0
			? t({
					message: plural(pr.phases.length, {
						one: `phase ${list}`,
						other: `phases ${list}`,
					}),
				})
			: null;
	const label = pr.url ? (
		<a
			href={pr.url}
			target="_blank"
			rel="noreferrer"
			className="underline decoration-border underline-offset-4 hover:decoration-current"
		>
			<Trans>PR #{number}</Trans>
		</a>
	) : (
		<span>
			<Trans>PR #{number}</Trans>
		</span>
	);
	const lastSeen = pr.lastSeen;
	return (
		<span className="flex min-w-0 flex-col">
			<span className="text-muted-foreground">
				{label}
				{phases && ` · ${phases}`}
				{!pr.confirmed && (
					<>
						{" · "}
						<Trans>not linked to a phase</Trans>
					</>
				)}
				{" · "}
				{text.stage[pr.stage]}
				{pr.stage !== "merged" && pr.stage !== "closed" && (
					<>
						{" · "}
						<span
							className={cn(
								pr.checks === "failed" && "text-red-700 dark:text-red-400",
								pr.checks === "passed" &&
									"text-emerald-700 dark:text-emerald-400",
							)}
						>
							{text.checks[pr.checks]}
						</span>
					</>
				)}
				{lastSeen !== null && (
					<>
						{" · "}
						<Trans>last seen {formatRelativeTime(lastSeen, now)}</Trans>
					</>
				)}
			</span>
			{pr.failures.map((failure, index) => (
				<span
					key={`${failure.source}:${failure.name}:${index}`}
					className="truncate text-red-700 dark:text-red-400"
					title={failure.cause ?? undefined}
				>
					{text.failure(failure)}
					{failure.cause && (
						<span className="text-muted-foreground">
							{" · "}
							<Trans>cause: {failure.cause}</Trans>
						</span>
					)}
					{openLog && failure.logId && (
						<>
							{" · "}
							<button
								type="button"
								onClick={() => openLog(failure.logId ?? "")}
								className="rounded text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
							>
								<Trans>Full log</Trans>
							</button>
						</>
					)}
				</span>
			))}
			{actions && repair && (
				<RepairControls pr={pr} state={repair} actions={actions} now={now} />
			)}
			{actions && merge && (
				<MergeControls pr={pr} state={merge} actions={actions} now={now} />
			)}
			{showPhases && pr.history.length > 0 && (
				<details className="text-muted-foreground">
					<summary className="cursor-pointer select-none">
						{t({
							message: plural(pr.history.length, {
								one: "# earlier result",
								other: "# earlier results",
							}),
						})}
					</summary>
					<ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
						{pr.history.map((item) => (
							<li key={`${item.at}:${item.label}:${item.commit}`}>
								{item.label} · {text.outcome[item.outcome]}
								{item.failedStep && ` (${item.failedStep})`}
								{item.commit && ` · ${item.commit.slice(0, 7)}`}
								{" · "}
								{formatRelativeTime(item.at, now)}
							</li>
						))}
					</ul>
				</details>
			)}
		</span>
	);
}
