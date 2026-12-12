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
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import { LuArrowDown, LuArrowUp, LuChevronsUp, LuX } from "react-icons/lu";
import type {
	CheckQueueEntry,
	CheckQueueLink,
} from "../../../../hooks/useCheckQueue";
import { CheckOrigin } from "../CheckOrigin";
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
}

function moment(iso: string | null): number | null {
	if (!iso) return null;
	const at = Date.parse(iso);
	return Number.isFinite(at) ? at : null;
}

/** One check in a computer's line: what it is, for which change, and since when. */
export function QueueEntryRow({
	entry,
	position,
	link,
	now,
	faded,
	moves,
}: QueueEntryRowProps) {
	const { t } = useLingui();
	const since = moment(entry.since);
	const startsAt = moment(entry.estimate?.startsAt ?? null);
	const endsAt = moment(entry.estimate?.endsAt ?? null);
	const workspace = link?.workspace?.name ?? entry.worktree;
	const waiting = position !== null;
	const elapsed = since === null ? null : formatElapsed(since, now);
	const startClock = startsAt === null ? null : formatClockTime(startsAt);
	const endClock = endsAt === null ? null : formatClockTime(endsAt);
	const name = entry.label || entry.task;
	return (
		<li
			className={cn(
				"flex min-w-0 items-center gap-2 py-1.5 transition-opacity",
				faded && "opacity-50",
			)}
		>
			<span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
				{waiting ? position : "▶"}
			</span>
			<span className="shrink-0 font-medium">{name}</span>
			<CheckOrigin branch={entry.branch} link={link} />
			{workspace && (
				<span className="hidden min-w-0 truncate text-muted-foreground @[640px]:inline">
					{workspace}
				</span>
			)}
			<span className="ml-auto flex shrink-0 items-center gap-2 text-xs tabular-nums text-muted-foreground">
				{waiting && startClock && endClock && (
					<span className="hidden @[640px]:inline">
						<Trans>
							start ~{startClock} · done ~{endClock}
						</Trans>
					</span>
				)}
				{elapsed &&
					(waiting ? (
						<span className="hidden @[640px]:inline">
							<Trans>waiting {elapsed}</Trans>
						</span>
					) : (
						<span>
							<Trans>running {elapsed}</Trans>
						</span>
					))}
			</span>
			{waiting && (
				<span className="flex shrink-0 items-center">
					<QueueIconButton label={t({ message: "Move up" })} onClick={moves.up}>
						<LuArrowUp className="size-3.5" />
					</QueueIconButton>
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
					{moves.cancel ? (
						<AlertDialog>
							<Tooltip>
								<TooltipTrigger asChild>
									<AlertDialogTrigger asChild>
										<Button
											variant="ghost"
											size="icon"
											className="size-6 text-muted-foreground hover:text-destructive"
											aria-label={t({ message: "Cancel" })}
										>
											<LuX className="size-3.5" />
										</Button>
									</AlertDialogTrigger>
								</TooltipTrigger>
								<TooltipContent>
									<Trans>Cancel</Trans>
								</TooltipContent>
							</Tooltip>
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
						<span className="size-6" />
					)}
				</span>
			)}
		</li>
	);
}
