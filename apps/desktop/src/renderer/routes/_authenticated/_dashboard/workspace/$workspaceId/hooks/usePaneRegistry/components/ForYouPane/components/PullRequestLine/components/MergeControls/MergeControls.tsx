import { Trans, useLingui } from "@lingui/react/macro";
import { formatClockTime, formatRelativeTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { useState } from "react";
import { LuCheck, LuCircleHelp, LuGitMerge, LuX } from "react-icons/lu";
import type { PullRequestActions } from "../../../../providers/PullRequestActionsProvider";
import type {
	MergeConditionName,
	MergeState,
} from "../../../../utils/mergeState";
import type { PullRequestStatus } from "../../../../utils/phaseStatus";

interface MergeControlsProps {
	pr: PullRequestStatus;
	state: MergeState;
	actions: PullRequestActions;
	now: number;
	/** A phase row shows the button and keeps the conditions for its details. */
	show?: "all" | "buttons" | "words";
	/** In a table every row has a button, so none of them is the screen's main one. */
	quiet?: boolean;
}

/** Whether the voorman would merge this PR, why not, and ‘Merge’ with an inline confirmation. */
export function MergeControls({
	pr,
	state,
	actions,
	now,
	show = "all",
	quiet = false,
}: MergeControlsProps) {
	const { t } = useLingui();
	const [confirmedHead, setConfirmedHead] = useState<string | null | false>(
		false,
	);
	const [busy, setBusy] = useState(false);
	const confirming = state.canMerge && confirmedHead === pr.head;
	const setConfirming = (on: boolean) => setConfirmedHead(on ? pr.head : false);
	const { verdict, progress, nextRoundAt } = state;
	const number = pr.number;
	const conditionText: Record<MergeConditionName, string> = {
		checks: t({ message: "The required checks are green on the head" }),
		review: t({ message: "The review covers the head" }),
		"no-rerun": t({ message: "It may merge without a new run" }),
	};
	const nextRound =
		nextRoundAt !== null
			? t({
					message: `Next round of the voorman: ± ${formatClockTime(nextRoundAt)}`,
				})
			: null;

	const progressText =
		progress.kind === "asked"
			? t({ message: `Merge asked ${formatRelativeTime(progress.at, now)}` })
			: progress.kind === "merging"
				? t({ message: "Being merged" })
				: progress.kind === "refused"
					? progress.answer
						? t({ message: `Not merged: ${progress.answer}` })
						: t({ message: "Not merged" })
					: null;

	const button =
		state.canMerge &&
		(confirming ? (
			<span className="flex items-center gap-1.5 rounded-lg border border-border bg-card py-0.5 pr-0.5 pl-2.5 text-xs shadow-sm">
				<span>{t({ message: `Merge #${number} now?` })}</span>
				<Button
					size="sm"
					className="h-6 px-2 text-xs"
					disabled={busy}
					onClick={async () => {
						setBusy(true);
						await actions.merge([pr]);
						setBusy(false);
						setConfirming(false);
					}}
				>
					<Trans>Merge</Trans>
				</Button>
				<Button
					size="sm"
					variant="ghost"
					className="h-6 px-2 text-xs"
					disabled={busy}
					onClick={() => setConfirming(false)}
				>
					<Trans>Not now</Trans>
				</Button>
			</span>
		) : (
			<Button
				size="sm"
				variant={quiet ? "outline" : "default"}
				className="h-6 px-2 text-xs"
				onClick={() => setConfirming(true)}
			>
				<LuGitMerge />
				<Trans>Merge</Trans>
			</Button>
		));
	if (show === "buttons") return button || null;

	if (verdict.kind === "unknown") {
		return (
			<span className="mt-1 text-muted-foreground">
				<Trans>Merging cannot be done here yet.</Trans>
				{pr.url && (
					<>
						{" "}
						<a
							href={pr.url}
							target="_blank"
							rel="noreferrer"
							className="underline decoration-border underline-offset-4 hover:text-foreground"
						>
							<Trans>Open the PR</Trans>
						</a>
					</>
				)}
			</span>
		);
	}

	return (
		<span className="mt-1 flex flex-col gap-1">
			<span className="flex flex-wrap items-center gap-1.5">
				<span className="font-medium">
					{verdict.kind === "ready" ? (
						<Trans>Ready to merge</Trans>
					) : verdict.firstReason ? (
						t({ message: `Waits for merge · not yet: ${verdict.firstReason}` })
					) : (
						<Trans>Waits for merge</Trans>
					)}
				</span>
				{show === "all" && button}
			</span>
			{progressText && (
				<span className="text-muted-foreground">{progressText}</span>
			)}
			<details className="text-muted-foreground" open={show === "words"}>
				<summary className="cursor-pointer select-none">
					<Trans>What the voorman checks</Trans>
				</summary>
				<ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
					{verdict.conditions.map((condition) => (
						<li key={condition.name} className="flex items-start gap-1.5">
							{condition.value === "yes" ? (
								<LuCheck
									className="mt-0.5 size-3.5 shrink-0 text-emerald-600"
									aria-label={t({ message: "yes" })}
								/>
							) : condition.value === "no" ? (
								<LuX
									className="mt-0.5 size-3.5 shrink-0 text-red-600"
									aria-label={t({ message: "no" })}
								/>
							) : (
								<LuCircleHelp
									className="mt-0.5 size-3.5 shrink-0"
									aria-label={t({ message: "unknown" })}
								/>
							)}
							<span>
								{conditionText[condition.name]}
								{condition.reason && ` · ${condition.reason}`}
							</span>
						</li>
					))}
					{verdict.kind === "not-yet" && verdict.conflict && (
						<li className="flex items-start gap-1.5">
							<LuX
								className="mt-0.5 size-3.5 shrink-0 text-red-600"
								aria-label={t({ message: "no" })}
							/>
							<span>{t({ message: `Conflict: ${verdict.conflict}` })}</span>
						</li>
					)}
					{nextRound && <li>{nextRound}</li>}
				</ul>
			</details>
		</span>
	);
}
