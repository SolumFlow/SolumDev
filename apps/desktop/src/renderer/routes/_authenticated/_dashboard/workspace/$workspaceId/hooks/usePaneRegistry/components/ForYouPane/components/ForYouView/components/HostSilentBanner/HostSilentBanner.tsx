import { Trans, useLingui } from "@lingui/react/macro";
import { formatClockTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { useEffect, useState } from "react";

const ASKED_FEEDBACK_MS = 4_000;

interface HostSilentBannerProps {
	/** Since when the host sends nothing; null when only its last answer failed. */
	silentSince: number | null;
	onReconnect?: () => void;
}

/** The host does not answer: what the view misses, since when, and a way to try again. */
export function HostSilentBanner({
	silentSince,
	onReconnect,
}: HostSilentBannerProps) {
	const { t } = useLingui();
	const [asked, setAsked] = useState(false);
	useEffect(() => {
		if (!asked) return;
		const timer = setTimeout(() => setAsked(false), ASKED_FEEDBACK_MS);
		return () => clearTimeout(timer);
	}, [asked]);
	const since = silentSince === null ? "" : formatClockTime(silentSince);
	return (
		<div
			role={silentSince === null ? "status" : "alert"}
			className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 rounded-[10px] border border-amber-500/40 bg-amber-500/10 px-3.5 py-[11px] text-[13px]"
		>
			<div className="min-w-[240px] flex-1">
				{silentSince === null ? (
					<Trans>
						The host service does not answer, so plan, checks and worktree are
						missing. Agent status and ports stay live.
					</Trans>
				) : (
					<>
						<b className="block font-semibold text-amber-800 dark:text-amber-300">
							<Trans>The app gets no answer from the host.</Trans>
						</b>
						{t({
							message: `Plans, checks and worktrees were not updated since ${since}.`,
						})}
					</>
				)}
			</div>
			{onReconnect && (
				<Button
					size="sm"
					variant="outline"
					disabled={asked}
					onClick={() => {
						setAsked(true);
						onReconnect();
					}}
				>
					{asked ? <Trans>Connecting…</Trans> : <Trans>Reconnect</Trans>}
				</Button>
			)}
		</div>
	);
}
