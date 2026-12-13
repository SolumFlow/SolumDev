import { Trans } from "@lingui/react/macro";
import { formatClockTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { useMemo, useState } from "react";
import { useTabAppearances } from "../../../SessionsPane/hooks/useTabAppearances";
import type {
	CheckQueueReading,
	CheckQueueStatus,
	PendingChange,
} from "../../hooks/useCheckQueue";
import type { CheckContextLookup } from "./components/CheckContext";
import { ComputerCard } from "./components/ComputerCard";
import { QueueNotice } from "./components/QueueNotice";
import {
	applyPendingChange,
	pendingEntryIds,
} from "./utils/applyPendingChange";

export interface CheckQueueProps {
	status: CheckQueueStatus | undefined;
	reading: CheckQueueReading | undefined;
	/** The host did not answer the last read. */
	readError: string | null;
	now: number;
	pending: PendingChange | null;
	onAllow: () => Promise<void>;
	onChange: (change: PendingChange) => void;
	onOpenLog: (logId: string) => void;
	/** The session of a workspace: its terminal, plan and phase. */
	sessionOf?: CheckContextLookup["sessionOf"];
	onOpenPlan?: (plan: string) => void;
}

/** Each check computer of the project: its load, what runs, what waits, and the order. */
export function CheckQueue({
	status,
	reading,
	readError,
	now,
	pending,
	onAllow,
	onChange,
	onOpenLog,
	sessionOf,
	onOpenPlan,
}: CheckQueueProps) {
	const tabLook = useTabAppearances();
	const lookup = useMemo<CheckContextLookup>(
		() => ({ sessionOf, lookOf: tabLook, onOpenPlan }),
		[sessionOf, tabLook, onOpenPlan],
	);
	const [allowing, setAllowing] = useState(false);
	const snapshot = useMemo(
		() =>
			reading?.snapshot ? applyPendingChange(reading.snapshot, pending) : null,
		[reading?.snapshot, pending],
	);
	const pendingIds = useMemo(() => pendingEntryIds(pending), [pending]);

	if (!status) {
		return (
			<p className="text-xs text-muted-foreground">
				<Trans>Looking for the check queue…</Trans>
			</p>
		);
	}
	if (status.state === "none") {
		return (
			<p className="text-xs text-muted-foreground">
				<Trans>
					This project has no check queue. A project names its read command in
					check-queue.json in its .paradev or .superset folder.
				</Trans>
			</p>
		);
	}
	if (status.state === "invalid") {
		const reason = status.reason;
		return (
			<QueueNotice>
				<Trans>
					The check queue of the main checkout cannot be used: {reason}
				</Trans>
			</QueueNotice>
		);
	}
	if (status.state === "ask") {
		return (
			<section className="flex max-w-xl flex-col gap-3 rounded-lg border p-4">
				<h3 className="font-semibold">
					<Trans>Allow the check queue commands?</Trans>
				</h3>
				<p className="text-xs text-muted-foreground">
					<Trans>
						To show its queue, the project runs these commands from its main
						checkout, with your own keys. They run every few seconds while this
						tab is open. When a command changes, you are asked again.
					</Trans>
				</p>
				<ul className="flex flex-col gap-1 font-mono text-[11px]">
					{Object.entries(status.commands).map(([name, argv]) =>
						argv ? (
							<li key={name} className="break-all">
								<span className="text-muted-foreground">{name}: </span>
								{argv.join(" ")}
							</li>
						) : null,
					)}
				</ul>
				<div>
					<Button
						size="sm"
						disabled={allowing}
						onClick={() => {
							setAllowing(true);
							void onAllow().finally(() => setAllowing(false));
						}}
					>
						<Trans>Allow</Trans>
					</Button>
				</div>
			</section>
		);
	}

	const lastRead = reading?.readAt ? formatClockTime(reading.readAt) : null;
	const problem = readError ?? reading?.error ?? null;
	return (
		<div className="flex flex-col gap-3">
			{problem && (
				<QueueNotice>
					{lastRead ? (
						<Trans>
							The queue could not be read: {problem}. This is how it looked at{" "}
							{lastRead}.
						</Trans>
					) : (
						<Trans>The queue could not be read: {problem}</Trans>
					)}
				</QueueNotice>
			)}
			{!snapshot ? (
				!problem && (
					<p className="text-xs text-muted-foreground">
						<Trans>Reading the queue…</Trans>
					</p>
				)
			) : snapshot.computers.length === 0 ? (
				<p className="text-xs text-muted-foreground">
					<Trans>The project lists no check computers.</Trans>
				</p>
			) : (
				<div className="flex flex-col gap-3.5">
					{snapshot.computers.map((computer) => (
						<ComputerCard
							key={computer.id}
							computer={computer}
							history={reading?.history[computer.id] ?? []}
							links={reading?.links ?? {}}
							now={now}
							pendingIds={pendingIds}
							onChange={pending ? null : onChange}
							canMove={status.canMove}
							canCancel={status.canCancel}
							onOpenLog={status.canShowLog ? onOpenLog : null}
							lookup={lookup}
						/>
					))}
				</div>
			)}
		</div>
	);
}
