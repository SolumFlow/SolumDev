import { Trans, useLingui } from "@lingui/react/macro";
import { formatClockTime, formatList } from "@superset/i18n/format";
import { cn } from "@superset/ui/utils";
import { toneChipClass } from "../../../../../SessionsPane/utils/sessionTone";
import type {
	CheckQueueComputer,
	CheckQueueLane,
	CheckQueueLink,
	CheckQueueMetricPoint,
	PendingChange,
} from "../../../../hooks/useCheckQueue";
import { ForYouCard } from "../../../ForYouCard";
import type { CheckContextLookup } from "../CheckContext";
import { ComputerMeter } from "../ComputerMeter";
import { type QueueEntryMoves, QueueEntryRow } from "../QueueEntryRow";
import { RecentChecks } from "../RecentChecks";
import { HoursLine } from "./components/HoursLine";

interface ComputerCardProps {
	computer: CheckQueueComputer;
	history: CheckQueueMetricPoint[];
	links: Record<string, CheckQueueLink>;
	now: number;
	pendingIds: ReadonlySet<string>;
	/** Null while a change runs, or when the project cannot move or cancel. */
	onChange: ((change: PendingChange) => void) | null;
	canMove: boolean;
	canCancel: boolean;
	onOpenLog: ((logId: string) => void) | null;
	lookup: CheckContextLookup;
}

function movesFor(
	lane: CheckQueueLane,
	index: number,
	props: Pick<ComputerCardProps, "onChange" | "canMove" | "canCancel">,
): QueueEntryMoves {
	const { onChange, canMove, canCancel } = props;
	const entry = lane.waiting[index];
	if (!entry || !onChange) return {};
	const previous = lane.waiting[index - 1];
	const next = lane.waiting[index + 1];
	const movable = canMove && entry.movable;
	return {
		up:
			movable && previous?.movable
				? () =>
						onChange({ kind: "move", entryId: entry.id, before: previous.id })
				: undefined,
		down:
			movable && next?.movable
				? () => onChange({ kind: "move", entryId: next.id, before: entry.id })
				: undefined,
		toFront:
			movable && index > 0
				? () => onChange({ kind: "move", entryId: entry.id, toFront: true })
				: undefined,
		cancel:
			canCancel && entry.cancellable
				? () => onChange({ kind: "cancel", entryId: entry.id })
				: undefined,
	};
}

/** One check computer: its name and load, what runs on it, what waits, what just finished. */
export function ComputerCard({
	computer,
	history,
	links,
	now,
	pendingIds,
	onChange,
	canMove,
	canCancel,
	onOpenLog,
	lookup,
}: ComputerCardProps) {
	const { t } = useLingui();
	const measuredAt = Date.parse(computer.measuredAt);
	const metrics = computer.reachable ? computer.metrics : null;
	const lastAnswer = Number.isFinite(measuredAt)
		? formatClockTime(measuredAt)
		: null;
	const reason = computer.error ?? "";
	const linkOf = (branch: string | null) =>
		branch ? links[branch] : undefined;
	const lanes = computer.lanes;
	const busy = lanes.some((lane) => lane.running);
	const nothing = lanes.every(
		(lane) => !lane.running && lane.waiting.length === 0,
	);

	if (!computer.reachable) {
		return (
			<ForYouCard className="border-dashed shadow-none">
				<article
					aria-label={computer.name}
					className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3"
				>
					<h3 className="m-0 text-[13.5px] font-bold">{computer.name}</h3>
					<span className={toneChipClass("mute", "border-dashed")}>
						<Trans>not reachable</Trans>
					</span>
					<span className="min-w-0 text-xs text-muted-foreground">
						{lastAnswer ? (
							<Trans>
								No answer since {lastAnswer}. {reason}
							</Trans>
						) : (
							reason
						)}
					</span>
				</article>
				<RecentChecks
					recent={computer.recent}
					links={links}
					now={now}
					onOpenLog={onOpenLog}
					lookup={lookup}
				/>
			</ForYouCard>
		);
	}

	return (
		<ForYouCard className="overflow-hidden">
			<article aria-label={computer.name}>
				<header className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 border-b border-border px-4 py-3">
					<h3 className="m-0 text-[13.5px] font-bold">{computer.name}</h3>
					<span className={toneChipClass(busy ? "info" : "mute")}>
						{busy && (
							<span className="size-1.5 shrink-0 rounded-full bg-current" />
						)}
						{busy ? <Trans>busy</Trans> : <Trans>idle</Trans>}
					</span>
					<span className="min-w-0 text-xs text-muted-foreground">
						{computer.hours ? (
							<HoursLine hours={computer.hours} now={now} />
						) : computer.can.length > 0 ? (
							t({ message: `runs ${formatList(computer.can)}` })
						) : null}
					</span>
					{metrics && <ComputerMeter metrics={metrics} history={history} />}
				</header>
				{nothing ? (
					<p className="m-0 px-4 py-3 text-xs text-muted-foreground">
						<Trans>Nothing runs or waits here.</Trans>
					</p>
				) : (
					lanes.map((lane) =>
						!lane.running && lane.waiting.length === 0 ? null : (
							<section key={lane.id}>
								{lanes.length > 1 && (
									<h4 className="m-0 border-b border-border bg-muted/40 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
										{lane.name}
									</h4>
								)}
								<ul
									className={cn(
										"m-0 flex list-none flex-col divide-y divide-border p-0",
									)}
								>
									{lane.running && (
										<QueueEntryRow
											entry={lane.running}
											position={null}
											link={linkOf(lane.running.branch)}
											now={now}
											faded={false}
											moves={{}}
											lookup={lookup}
										/>
									)}
									{lane.waiting.map((entry, index) => (
										<QueueEntryRow
											key={entry.id}
											entry={entry}
											position={index + 1}
											link={linkOf(entry.branch)}
											now={now}
											faded={pendingIds.has(entry.id)}
											moves={movesFor(lane, index, {
												onChange,
												canMove,
												canCancel,
											})}
											lookup={lookup}
										/>
									))}
								</ul>
							</section>
						),
					)
				)}
				<RecentChecks
					recent={computer.recent}
					links={links}
					now={now}
					onOpenLog={onOpenLog}
					lookup={lookup}
				/>
			</article>
		</ForYouCard>
	);
}
