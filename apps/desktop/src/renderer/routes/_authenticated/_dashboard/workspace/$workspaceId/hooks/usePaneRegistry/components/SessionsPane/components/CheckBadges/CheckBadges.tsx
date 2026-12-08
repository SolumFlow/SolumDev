import { Trans, useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import type { SessionCheck } from "../../utils/deriveSessionRows";
import { type SessionTone, toneChipClass } from "../../utils/sessionTone";

const CHECK_TONE: Record<SessionCheck["state"], SessionTone> = {
	passed: "ok",
	failed: "bad",
	queued: "info",
	running: "info",
};

const CHECK_MARK: Partial<Record<SessionCheck["state"], string>> = {
	passed: "✓",
	failed: "✕",
};

interface CheckBadgesProps {
	checks: SessionCheck[] | "unreadable" | null;
}

export function CheckBadges({ checks }: CheckBadgesProps) {
	const { t } = useLingui();
	if (checks === "unreadable") {
		return (
			<span className="text-xs text-muted-foreground">
				<Trans>not readable</Trans>
			</span>
		);
	}
	if (!checks || checks.length === 0) {
		return (
			<span className="text-xs text-muted-foreground/70">
				<Trans>none yet</Trans>
			</span>
		);
	}
	const stateLabel: Record<SessionCheck["state"], string> = {
		passed: t({ message: "passed" }),
		failed: t({ message: "failed" }),
		queued: t({ message: "in the queue" }),
		running: t({ message: "running" }),
	};
	return (
		<span className="flex flex-wrap gap-1">
			{checks.map((check) => (
				<span
					key={check.name}
					title={`${check.name}: ${stateLabel[check.state]}${check.detail ? ` · ${check.detail}` : ""}`}
					className={toneChipClass(
						CHECK_TONE[check.state],
						cn(
							"gap-1 px-1.5 text-[11px] leading-[18px]",
							check.state === "queued" && "border-dashed bg-transparent",
							check.state === "failed" && "font-semibold",
						),
					)}
				>
					{CHECK_MARK[check.state] && (
						<span aria-hidden className="font-bold">
							{CHECK_MARK[check.state]}
						</span>
					)}
					{check.state === "running" && (
						<span aria-hidden className="size-1.5 rounded-full bg-current" />
					)}
					{check.name}
					{check.state === "queued" && check.position !== undefined && (
						<span>#{check.position}</span>
					)}
				</span>
			))}
		</span>
	);
}
