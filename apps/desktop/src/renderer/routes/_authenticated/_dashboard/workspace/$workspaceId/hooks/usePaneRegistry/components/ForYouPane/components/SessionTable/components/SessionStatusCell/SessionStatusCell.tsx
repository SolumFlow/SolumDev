import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatCompactRelativeTime } from "@superset/i18n/format";
import type { ReactNode } from "react";
import { focusQuestionCard } from "../../../../../QuestionCard";
import { useDescribeCheck } from "../../../../../SessionsPane/hooks/useDescribeCheck";
import type { SessionRow } from "../../../../../SessionsPane/utils/deriveSessionRows";
import {
	type SessionTone,
	toneChipClass,
} from "../../../../../SessionsPane/utils/sessionTone";

interface SessionStatusCellProps {
	row: SessionRow;
	now: number;
	statusReady: boolean;
}

function Chip({
	tone,
	dashed = false,
	dot = true,
	children,
}: {
	tone: SessionTone;
	dashed?: boolean;
	dot?: boolean;
	children: ReactNode;
}) {
	return (
		<span
			className={toneChipClass(
				tone,
				dashed ? "shrink-0 border-dashed" : "shrink-0",
			)}
		>
			{dot && <span className="size-1.5 shrink-0 rounded-full bg-current" />}
			{children}
		</span>
	);
}

/** What the session waits on as one chip and, beside it, one short line about why. */
export function SessionStatusCell({
	row,
	now,
	statusReady,
}: SessionStatusCellProps) {
	const { t } = useLingui();
	const describeCheck = useDescribeCheck(now);
	const { waitingOn } = row;
	const step =
		row.activity && !row.activity.unreadable ? row.activity.step : null;
	let chip: ReactNode;
	let note: ReactNode = null;
	switch (waitingOn.kind) {
		case "questions": {
			chip = waitingOn.failed ? (
				<Chip tone="bad">
					<Trans>Failed · waiting on you</Trans>
				</Chip>
			) : (
				<Chip tone="you">
					<Trans>Waiting on you</Trans>
				</Chip>
			);
			note = (
				<>
					{t({
						message: plural(waitingOn.count, {
							one: "# question",
							other: "# questions",
						}),
					})}
					{" · "}
					<button
						type="button"
						onClick={(event) => {
							event.stopPropagation();
							focusQuestionCard(row.workspaceId);
						}}
						className="rounded font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					>
						<Trans>Answer</Trans>
					</button>
				</>
			);
			break;
		}
		case "you":
			chip = (
				<Chip tone="you">
					<Trans>Waiting on you</Trans>
				</Chip>
			);
			note = waitingOn.needs ?? t({ message: "asks for input" });
			break;
		case "failed":
			chip = (
				<Chip tone="bad">
					<Trans>Failed</Trans>
				</Chip>
			);
			note = t({ message: "the agent stopped with an error" });
			break;
		case "no-step":
			chip = (
				<Chip tone="you" dashed dot={false}>
					<Trans>No step finished</Trans>
				</Chip>
			);
			note =
				row.lastAgentEventAt === null
					? null
					: t({
							message: `last step ${formatCompactRelativeTime(row.lastAgentEventAt, now)}`,
						});
			break;
		case "queued":
		case "check-running":
			chip = (
				<Chip tone="info">
					<Trans>Waiting for a check</Trans>
				</Chip>
			);
			note = describeCheck(waitingOn.check);
			break;
		case "stale-check":
			chip = (
				<Chip tone="you" dashed dot={false}>
					<Trans>Check without word</Trans>
				</Chip>
			);
			note = describeCheck(waitingOn.check);
			break;
		case "review":
			chip = (
				<Chip tone="ok">
					<Trans>Done</Trans>
				</Chip>
			);
			note = t({ message: "you: review" });
			break;
		case "continuing":
			chip = (
				<Chip tone="busy">
					<Trans>Continuing</Trans>
				</Chip>
			);
			note = step;
			break;
		case "working":
			chip = (
				<Chip tone="busy">
					<Trans>Working</Trans>
				</Chip>
			);
			note = step;
			break;
		case "idle":
			chip = (
				<Chip tone="mute" dashed dot={false}>
					<Trans>Idle</Trans>
				</Chip>
			);
			note =
				row.lastAgentEventAt === null
					? null
					: t({
							message: `last word ${formatCompactRelativeTime(row.lastAgentEventAt, now)}`,
						});
			break;
	}
	if (!statusReady && waitingOn.kind !== "questions") {
		return <span className="text-xs text-muted-foreground/50">…</span>;
	}
	return (
		<span className="flex min-w-0 items-center gap-2">
			{chip}
			{note && (
				<span className="min-w-0 truncate text-[12.5px] text-muted-foreground">
					{note}
				</span>
			)}
		</span>
	);
}
