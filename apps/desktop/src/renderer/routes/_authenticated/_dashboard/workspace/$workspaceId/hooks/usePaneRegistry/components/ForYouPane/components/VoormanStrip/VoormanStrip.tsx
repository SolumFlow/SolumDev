import { Trans, useLingui } from "@lingui/react/macro";
import { formatClockTime, formatElapsed } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { useId, useState } from "react";
import {
	LuChevronDown,
	LuChevronUp,
	LuPlay,
	LuSquareTerminal,
} from "react-icons/lu";
import {
	SessionTabChip,
	type TabLook,
} from "../../../SessionsPane/components/SessionTabChip";
import type { SessionActions } from "../../../SessionsPane/hooks/useSessionActions";
import type { SessionRow } from "../../../SessionsPane/utils/deriveSessionRows";
import { isVoormanAlive } from "../../../SessionsPane/utils/isVoormanAlive";
import { ForYouCard } from "../ForYouCard";
import { HelpTip } from "../HelpTip";
import { ToneChip } from "../ToneChip";

interface VoormanStripProps {
	row: SessionRow;
	now: number;
	actions: SessionActions;
	look: TabLook | null;
	/** His last round and the next one he plans, from his assessment file. */
	round: { at: number | null; nextAt: number | null } | null;
}

/** One short line about the voorman: his tab and when he comes next. What he last wrote opens on request. */
export function VoormanStrip({
	row,
	now,
	actions,
	look,
	round,
}: VoormanStripProps) {
	const { t } = useLingui();
	const activity =
		row.activity && !row.activity.unreadable ? row.activity : null;
	const alive = isVoormanAlive(row, now);
	const busy = row.agentStatus === "working";
	const last = round?.at ? formatClockTime(round.at) : null;
	const step = activity?.step ?? null;
	const [open, setOpen] = useState(false);
	const stepId = useId();
	return (
		<ForYouCard>
			<section
				aria-label={t({ message: "Voorman" })}
				className="flex flex-wrap items-center gap-x-2.5 gap-y-2 px-3.5 py-2.5 text-[13px]"
			>
				<SessionTabChip name={row.name} look={look} working={busy} />
				{busy ? (
					<ToneChip tone="busy">
						<Trans>doing his round</Trans>
					</ToneChip>
				) : alive ? (
					round?.nextAt && (
						<ToneChip tone="mute" dashed dot={false}>
							{t({
								message: `next round ± ${formatClockTime(round.nextAt)}`,
							})}
						</ToneChip>
					)
				) : (
					<ToneChip tone="mute" dashed dot={false}>
						{activity
							? t({
									message: `quiet for ${formatElapsed(Date.parse(activity.updatedAt), now)}`,
								})
							: t({ message: "quiet" })}
					</ToneChip>
				)}
				<p className="m-0 min-w-0 flex-1 basis-32 truncate text-muted-foreground">
					{last && t({ message: `Last round ${last}` })}
				</p>
				{step && (
					<Button
						size="xs"
						variant="ghost"
						className="text-muted-foreground"
						aria-expanded={open}
						aria-controls={stepId}
						onClick={() => setOpen((value) => !value)}
					>
						{open ? <LuChevronUp /> : <LuChevronDown />}
						<Trans>His last step</Trans>
					</Button>
				)}
				{!alive && (
					<Button
						size="xs"
						onClick={() => void actions.startVoorman(row.workspaceId)}
					>
						<LuPlay />
						<Trans>Start voorman</Trans>
					</Button>
				)}
				<Button
					size="xs"
					variant="ghost"
					className="text-muted-foreground"
					onClick={() =>
						actions.openTerminal(row.workspaceId, row.agentTerminalId)
					}
				>
					<LuSquareTerminal />
					<Trans>Terminal</Trans>
				</Button>
				<HelpTip
					text={t({
						message:
							"The voorman divides phases over sessions and merges green PRs. Why he starts nothing for a plan, you see in that plan.",
					})}
				/>
				{step && (
					<p
						id={stepId}
						hidden={!open}
						className="m-0 basis-full break-words text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]"
					>
						{step}
					</p>
				)}
			</section>
		</ForYouCard>
	);
}
