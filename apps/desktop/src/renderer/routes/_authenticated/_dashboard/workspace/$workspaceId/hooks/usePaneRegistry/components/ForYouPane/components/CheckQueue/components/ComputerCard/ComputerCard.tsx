import { Trans, useLingui } from "@lingui/react/macro";
import {
	formatClockTime,
	formatCompactRelativeTime,
	formatNumber,
} from "@superset/i18n/format";
import { cn } from "@superset/ui/utils";
import { ResourceSparkline } from "renderer/routes/_authenticated/components/ResourceSparkline";
import type {
	CheckQueueComputer,
	CheckQueueLane,
	CheckQueueLink,
	CheckQueueMetricPoint,
	PendingChange,
} from "../../../../hooks/useCheckQueue";
import { type QueueEntryMoves, QueueEntryRow } from "../QueueEntryRow";
import { RecentChecks } from "../RecentChecks";
import { HoursLine } from "./components/HoursLine";

export const LOW_DISK_FRACTION = 0.1;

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
}

const percent = (value: number) =>
	formatNumber(value / 100, { style: "percent", maximumFractionDigits: 0 });
const gigabytes = (bytes: number) =>
	formatNumber(bytes / 1e9, {
		style: "unit",
		unit: "gigabyte",
		maximumFractionDigits: 0,
	});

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

/** One check computer: how busy it is, what runs on it, what waits, what just finished. */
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
}: ComputerCardProps) {
	const { t } = useLingui();
	const measuredAt = Date.parse(computer.measuredAt);
	const metrics = computer.reachable ? computer.metrics : null;
	const lastAnswer = Number.isFinite(measuredAt)
		? formatClockTime(measuredAt)
		: null;
	const reason = computer.error ?? "";
	const updated = Number.isFinite(measuredAt)
		? formatCompactRelativeTime(measuredAt, now)
		: null;
	const lowDisk =
		!!metrics &&
		metrics.diskTotalBytes > 0 &&
		metrics.diskFreeBytes / metrics.diskTotalBytes < LOW_DISK_FRACTION;
	const linkOf = (branch: string | null) =>
		branch ? links[branch] : undefined;
	const lanes = computer.lanes;
	const nothing = lanes.every(
		(lane) => !lane.running && lane.waiting.length === 0,
	);

	return (
		<article
			aria-label={computer.name}
			className="flex min-w-0 flex-col gap-3 rounded-lg border p-3"
		>
			<header className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
				<span
					role="img"
					aria-label={
						computer.reachable
							? t({ message: "reachable" })
							: t({ message: "not reachable" })
					}
					className={cn(
						"size-2 shrink-0 translate-y-[-1px] rounded-full",
						computer.reachable ? "bg-emerald-500" : "bg-muted-foreground/40",
					)}
				/>
				<h3 className="font-semibold">{computer.name}</h3>
				{computer.hours && (
					<span className="text-xs text-muted-foreground">
						<HoursLine hours={computer.hours} now={now} />
					</span>
				)}
				{updated && (
					<span className="ml-auto text-xs tabular-nums text-muted-foreground">
						<Trans>updated {updated}</Trans>
					</span>
				)}
			</header>

			{!computer.reachable ? (
				<p className="text-xs text-muted-foreground">
					{lastAnswer ? (
						<Trans>
							No answer since {lastAnswer}. {reason}
						</Trans>
					) : (
						reason
					)}
				</p>
			) : (
				<>
					{metrics && (
						<div className="grid grid-cols-3 gap-2">
							<ResourceSparkline
								compact
								label={t({ message: "CPU" })}
								current={percent(metrics.cpuPercent)}
								color="var(--chart-1)"
								samples={history}
								getValue={(point) => point.cpuPercent}
								formatValue={percent}
							/>
							<ResourceSparkline
								compact
								label={t({ message: "Memory" })}
								current={percent(metrics.memoryPercent)}
								color="var(--chart-2)"
								samples={history}
								getValue={(point) => point.memoryPercent}
								formatValue={percent}
							/>
							<div
								className={cn(lowDisk && "text-amber-700 dark:text-amber-300")}
							>
								<ResourceSparkline
									compact
									label={t({ message: "Free disk" })}
									current={gigabytes(metrics.diskFreeBytes)}
									color={lowDisk ? "var(--color-amber-500)" : "var(--chart-3)"}
									samples={history}
									getValue={(point) => point.diskFreeBytes}
									formatValue={gigabytes}
								/>
							</div>
						</div>
					)}
					{nothing ? (
						<p className="text-xs text-muted-foreground">
							<Trans>Nothing runs or waits here.</Trans>
						</p>
					) : (
						lanes.map((lane) =>
							!lane.running && lane.waiting.length === 0 ? null : (
								<section key={lane.id} className="flex flex-col">
									{lanes.length > 1 && (
										<h4 className="text-xs font-medium text-muted-foreground">
											{lane.name}
										</h4>
									)}
									<ul className="flex flex-col divide-y divide-border/50">
										{lane.running && (
											<QueueEntryRow
												entry={lane.running}
												position={null}
												link={linkOf(lane.running.branch)}
												now={now}
												faded={false}
												moves={{}}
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
											/>
										))}
									</ul>
								</section>
							),
						)
					)}
				</>
			)}
			<RecentChecks
				recent={computer.recent}
				links={links}
				now={now}
				onOpenLog={onOpenLog}
			/>
		</article>
	);
}
