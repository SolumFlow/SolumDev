import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatCompactRelativeTime } from "@superset/i18n/format";
import type { ReactNode } from "react";
import { useDescribeCheck } from "../../hooks/useDescribeCheck";
import type { WaitingOn } from "../../utils/deriveSessionRows";
import { type SessionTone, toneChipClass } from "../../utils/sessionTone";

interface WaitLabelProps {
	waitingOn: WaitingOn;
	lastAgentEventAt: number | null;
	now: number;
}

function Chip({
	tone,
	dot = true,
	dashed = false,
	children,
}: {
	tone: SessionTone;
	dot?: boolean;
	dashed?: boolean;
	children: ReactNode;
}) {
	return (
		<span className={toneChipClass(tone, dashed ? "border-dashed" : undefined)}>
			{dot && <span className="size-1.5 shrink-0 rounded-full bg-current" />}
			{children}
		</span>
	);
}

export function WaitLabel({
	waitingOn,
	lastAgentEventAt,
	now,
}: WaitLabelProps) {
	const { t } = useLingui();
	const describeCheck = useDescribeCheck(now);
	let chip: ReactNode;
	let note: string | null = null;
	switch (waitingOn.kind) {
		case "questions":
			chip = waitingOn.failed ? (
				<Chip tone="bad">
					<Trans>Failed · waiting on you</Trans>
				</Chip>
			) : (
				<Chip tone="you">
					<Trans>Waiting on you</Trans>
				</Chip>
			);
			note = t({
				message: plural(waitingOn.count, {
					one: "# question",
					other: "# questions",
				}),
			});
			break;
		case "continuing":
			chip = (
				<Chip tone="go">
					<Trans>Continuing</Trans>
				</Chip>
			);
			break;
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
				<Chip tone="you" dot={false} dashed>
					<Trans>No step finished</Trans>
				</Chip>
			);
			note =
				lastAgentEventAt === null
					? null
					: t({
							message: `last step ${formatCompactRelativeTime(lastAgentEventAt, now)}`,
						});
			break;
		case "queued":
			chip = (
				<Chip tone="info">
					<Trans>Test server</Trans>
				</Chip>
			);
			note = describeCheck(waitingOn.check);
			break;
		case "check-running":
			chip = (
				<Chip tone="info">
					<Trans>Test server</Trans>
				</Chip>
			);
			note = describeCheck(waitingOn.check);
			break;
		case "stale-check":
			chip = (
				<Chip tone="you" dot={false} dashed>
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
		case "working":
			chip = (
				<Chip tone="go">
					<Trans>Working</Trans>
				</Chip>
			);
			break;
		case "idle":
			chip = (
				<Chip tone="mute" dot={false}>
					<Trans>Idle</Trans>
				</Chip>
			);
			break;
	}
	return (
		<span className="flex w-full min-w-0 flex-col items-start gap-0.5">
			{chip}
			{note && (
				<small
					title={note}
					className="line-clamp-2 w-full min-w-0 break-words pl-px text-[11.5px] text-muted-foreground [overflow-wrap:anywhere]"
				>
					{note}
				</small>
			)}
		</span>
	);
}
