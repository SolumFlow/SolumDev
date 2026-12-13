import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Skeleton } from "@superset/ui/skeleton";
import { useState } from "react";
import type {
	PlannerBoardState,
	PlannerCommandInput,
} from "../../hooks/usePlannerBoard";
import { ForYouCard } from "../ForYouCard";
import { PlannerControls } from "./components/PlannerControls";
import { PlannerIncidents } from "./components/PlannerIncidents";
import { PlannerPhaseDetail } from "./components/PlannerPhaseDetail";
import { PlannerPhaseGroups } from "./components/PlannerPhaseGroups";
import { PlannerStrip } from "./components/PlannerStrip";

interface PlannerBoardProps {
	board: PlannerBoardState;
	onCommand: (command: PlannerCommandInput) => Promise<boolean>;
	onEmergencyStop: (on: boolean) => Promise<boolean>;
	onMarkRead: (id: string) => Promise<boolean>;
	onRetry: () => void;
}

/** What the central planner decided and why, on top of the plans. Off, it shows nothing. */
export function PlannerBoard({
	board,
	onCommand,
	onEmergencyStop,
	onMarkRead,
	onRetry,
}: PlannerBoardProps) {
	const { t } = useLingui();
	const [selected, setSelected] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const title = t({ message: "Planner" });

	if (board.kind === "loading") {
		return (
			<ForYouCard title={title} lead="mute">
				<div aria-busy className="flex flex-col gap-2 px-4 py-3">
					<Skeleton className="h-[22px] w-72" />
					<Skeleton className="h-7 w-full" />
					<Skeleton className="h-7 w-full" />
					<Skeleton className="h-7 w-2/3" />
				</div>
			</ForYouCard>
		);
	}
	if (board.kind === "error") {
		return (
			<ForYouCard title={title} lead="bad">
				<div
					role="alert"
					className="flex flex-wrap items-center gap-3 px-4 py-3"
				>
					<span className="min-w-0 flex-1">
						<Trans>The planner board could not be read from this host.</Trans>{" "}
						<span className="text-muted-foreground">{board.message}</span>
					</span>
					<Button size="xs" variant="outline" onClick={onRetry}>
						<Trans>Try again</Trans>
					</Button>
				</div>
			</ForYouCard>
		);
	}
	if (board.kind === "unsupported") {
		return (
			<ForYouCard>
				<p className="m-0 px-4 py-2.5 text-muted-foreground">
					<Trans>
						This host has no planner yet. It comes with a newer host service.
					</Trans>
				</p>
			</ForYouCard>
		);
	}

	const data = board.data;
	if (data.mode === "off") return null;
	const open = data.phases.filter((phase) => phase.group !== "done");
	const current =
		open.find((phase) => phase.key === selected) ?? open[0] ?? null;
	const act = async (send: () => Promise<boolean>) => {
		setBusy(true);
		try {
			await send();
		} finally {
			setBusy(false);
		}
	};
	return (
		<ForYouCard
			title={title}
			lead={
				data.controls.emergencyStop || data.watchdog?.state === "alarm"
					? "bad"
					: data.simulation
						? "paused"
						: "info"
			}
		>
			<PlannerStrip data={data} />
			<div className="grid grid-cols-1 border-t border-border @[760px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
				<PlannerPhaseGroups
					phases={open}
					selected={current?.key ?? null}
					onSelect={setSelected}
					onOpen={(key) => {
						setSelected(key);
						document.getElementById(`planner-detail-${key}`)?.focus();
					}}
				/>
				{current && (
					<div className="border-t border-border @[760px]:border-t-0 @[760px]:border-l">
						<PlannerPhaseDetail
							phase={current}
							data={data}
							busy={busy}
							onCommand={(command) => void act(() => onCommand(command))}
						/>
					</div>
				)}
			</div>
			<PlannerIncidents
				data={data}
				onMarkRead={(id) => void act(() => onMarkRead(id))}
			/>
			<PlannerControls
				data={data}
				busy={busy}
				onCommand={(command) => void act(() => onCommand(command))}
				onEmergencyStop={(on) => void act(() => onEmergencyStop(on))}
			/>
		</ForYouCard>
	);
}
