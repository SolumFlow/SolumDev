import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatCompactRelativeTime } from "@superset/i18n/format";
import type { ReactNode } from "react";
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
			note = t({ message: "asks for input" });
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
			note =
				waitingOn.check.position === undefined
					? t({ message: `${waitingOn.check.name} in the queue` })
					: t({
							message: `${waitingOn.check.name}, place ${waitingOn.check.position} in the queue`,
						});
			break;
		case "check-running":
			chip = (
				<Chip tone="info">
					<Trans>Test server</Trans>
				</Chip>
			);
			note = t({ message: `${waitingOn.check.name} is running` });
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
		<span className="flex min-w-0 flex-col items-start gap-0.5">
			{chip}
			{note && (
				<small className="max-w-full truncate pl-px text-[11.5px] text-muted-foreground">
					{note}
				</small>
			)}
		</span>
	);
}
