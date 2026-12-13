import { Trans, useLingui } from "@lingui/react/macro";
import { formatClockTime, formatElapsed } from "@superset/i18n/format";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@superset/ui/alert-dialog";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { LuArrowDown, LuChevronsUp } from "react-icons/lu";
import type {
	CheckQueueEntry,
	CheckQueueLink,
} from "../../../../hooks/useCheckQueue";
import { CheckContext, type CheckContextLookup } from "../CheckContext";
import { QueuePosition } from "../QueuePosition";
import { QueueIconButton } from "./components/QueueIconButton";

export interface QueueEntryMoves {
	up?: () => void;
	down?: () => void;
	toFront?: () => void;
	cancel?: () => void;
}

interface QueueEntryRowProps {
	entry: CheckQueueEntry;
	/** Place in the line, from 1; null for the check that runs. */
	position: number | null;
	link: CheckQueueLink | undefined;
	now: number;
	faded: boolean;
	moves: QueueEntryMoves;
	lookup: CheckContextLookup;
}

function moment(iso: string | null): number | null {
	if (!iso) return null;
	const at = Date.parse(iso);
	return Number.isFinite(at) ? at : null;
}

/** One check in a computer's line: what it is, how long it takes, for whom, and how to change it. */
export function QueueEntryRow({
	entry,
	position,
	link,
	now,
	faded,
	moves,
	lookup,
}: QueueEntryRowProps) {
	const { t } = useLingui();
	const since = moment(entry.since);
	const startsAt = moment(entry.estimate?.startsAt ?? null);
	const endsAt = moment(entry.estimate?.endsAt ?? null);
	const waiting = position !== null;
	const name = entry.label || entry.task;
	const timing: string[] = [];
	if (since !== null) {
		const elapsed = formatElapsed(since, now);
		timing.push(
			waiting
				? t({ message: `waiting ${elapsed}` })
				: t({ message: `running ${elapsed}` }),
		);
	}
	if (waiting && startsAt !== null) {
		timing.push(t({ message: `start ~${formatClockTime(startsAt)}` }));
	}
	if (!waiting && endsAt !== null && endsAt > now) {
		timing.push(t({ message: `about ${formatElapsed(now, endsAt)} left` }));
	}
	if (endsAt !== null) {
		timing.push(t({ message: `done ~${formatClockTime(endsAt)}` }));
	}
	return (
		<li
			className={cn(
				"group grid grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 transition-opacity",
				faded && "opacity-50",
			)}
		>
			<QueuePosition position={position} />
			<span className="flex min-w-0 flex-col gap-1">
				<span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
					<span className="font-semibold">{name}</span>
					{timing.length > 0 && (
						<span className="text-xs tabular-nums text-muted-foreground">
							{timing.join(" · ")}
						</span>
					)}
				</span>
				<CheckContext
					branch={entry.branch}
					commit={entry.commit}
					link={link}
					workspaceName={link?.workspace?.name ?? entry.worktree}
					lookup={lookup}
				/>
			</span>
			{waiting && (
				<span className="flex shrink-0 items-center gap-0.5">
					<span className="flex opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
						<QueueIconButton
							label={t({ message: "Move down" })}
							onClick={moves.down}
						>
							<LuArrowDown className="size-3.5" />
						</QueueIconButton>
						<QueueIconButton
							label={t({ message: "Move to the front" })}
							onClick={moves.toFront}
						>
							<LuChevronsUp className="size-3.5" />
						</QueueIconButton>
					</span>
					<Button
						variant="ghost"
						size="xs"
						disabled={!moves.up}
						onClick={moves.up}
					>
						<Trans>Move up</Trans>
					</Button>
					{moves.cancel ? (
						<AlertDialog>
							<AlertDialogTrigger asChild>
								<Button variant="ghost" size="xs">
									<Trans>Cancel</Trans>
								</Button>
							</AlertDialogTrigger>
							<AlertDialogContent>
								<AlertDialogHeader>
									<AlertDialogTitle>
										<Trans>Cancel this check?</Trans>
									</AlertDialogTitle>
									<AlertDialogDescription>
										<Trans>
											{name} leaves the line. The session that asked for it goes
											on without it and does not queue it again. This cannot be
											undone.
										</Trans>
									</AlertDialogDescription>
								</AlertDialogHeader>
								<AlertDialogFooter>
									<AlertDialogCancel>
										<Trans>Keep it</Trans>
									</AlertDialogCancel>
									<AlertDialogAction
										variant="destructive"
										onClick={moves.cancel}
									>
										<Trans>Cancel check</Trans>
									</AlertDialogAction>
								</AlertDialogFooter>
							</AlertDialogContent>
						</AlertDialog>
					) : (
						<Button variant="ghost" size="xs" disabled>
							<Trans>Cancel</Trans>
						</Button>
					)}
				</span>
			)}
		</li>
	);
}
