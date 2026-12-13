import { useLingui } from "@lingui/react/macro";
import { formatClockTime } from "@superset/i18n/format";
import type { ReactNode } from "react";

interface WaitingMetaProps {
	/** The session's tab chip. */
	chip: ReactNode;
	planTitle: string | null;
	onOpenPlan?: () => void;
	phase: number | null;
	at: number;
}

/** Where a thing that waits comes from: the session, the plan, the phase and the time. */
export function WaitingMeta({
	chip,
	planTitle,
	onOpenPlan,
	phase,
	at,
}: WaitingMetaProps) {
	const { t } = useLingui();
	const time = formatClockTime(at);
	return (
		<>
			{chip}
			{planTitle &&
				(onOpenPlan ? (
					<button
						type="button"
						onClick={onOpenPlan}
						className="min-w-0 max-w-full truncate text-left underline decoration-border underline-offset-[3px] hover:text-foreground hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					>
						{planTitle}
					</button>
				) : (
					<span className="min-w-0 truncate">{planTitle}</span>
				))}
			<span className="tabular-nums">
				{phase !== null ? t({ message: `phase ${phase} · ${time}` }) : time}
			</span>
		</>
	);
}
