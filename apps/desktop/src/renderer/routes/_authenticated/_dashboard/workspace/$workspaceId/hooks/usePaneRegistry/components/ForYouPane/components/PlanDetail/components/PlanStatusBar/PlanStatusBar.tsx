import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { useEffect, useRef, useState } from "react";
import type { PlanCommands } from "../../../../hooks/usePlanCommands";
import { usePlanNextText } from "../../../../hooks/usePlanNextText";
import { usePlanRouteText } from "../../../../hooks/usePlanRouteText";
import {
	availablePlanCommands,
	isPlanCommand,
	PLAN_BUTTON_LABELS,
	type PlanButtonKind,
} from "../../../../utils/planCommands";
import { PlanLocationChip } from "../../../PlanLocationChip";
import { PlanStatusChip } from "../../../PlanStatusChip";
import type { PlanTableEntry } from "../../../PlanTable";
import { StartLoadLine } from "../../../StartLoadLine";

/** A sent command keeps its button off this long, so a double click sends it once. */
export const COMMAND_COOLDOWN_MS = 10_000;

interface PlanStatusBarProps {
	entry: PlanTableEntry;
	commands: PlanCommands;
	now: number;
}

const startsASession = (kind: PlanButtonKind) =>
	kind === "start" || kind === "continue";

/** How the plan stands, what it needs, and the buttons that move it on. */
export function PlanStatusBar({ entry, commands, now }: PlanStatusBarProps) {
	const { t, i18n } = useLingui();
	const nextText = usePlanNextText(now);
	const routeText = usePlanRouteText();
	const { model, status, marked, queued = false } = entry;
	const [cooling, setCooling] = useState<ReadonlySet<PlanButtonKind>>(
		new Set(),
	);
	const timers = useRef<number[]>([]);
	useEffect(
		() => () => {
			for (const timer of timers.current) window.clearTimeout(timer);
		},
		[],
	);
	const { primary, others } = availablePlanCommands(status, {
		marked,
		queued,
	});
	const buttons = primary ? [primary, ...others] : others;

	const run = (kind: PlanButtonKind) => {
		setCooling((previous) => new Set(previous).add(kind));
		timers.current.push(
			window.setTimeout(() => {
				setCooling((previous) => {
					const next = new Set(previous);
					next.delete(kind);
					return next;
				});
			}, COMMAND_COOLDOWN_MS),
		);
		void commands.press(kind, entry);
	};
	const routeOf = (kind: PlanButtonKind) =>
		isPlanCommand(kind)
			? routeText(commands.routeFor(kind, entry), kind)
			: null;
	const goesNowhere = (kind: PlanButtonKind) =>
		isPlanCommand(kind) && commands.routeFor(kind, entry).kind === "none";
	const where = primary ? routeOf(primary) : null;
	const text = nextText(status.next);

	return (
		<section
			aria-label={t({ message: "Status" })}
			className="flex flex-wrap items-start gap-x-6 gap-y-3 rounded-[10px] border border-border bg-card px-3.5 py-3"
		>
			<div className="flex min-w-0 flex-1 basis-64 flex-col items-start gap-1">
				<div className="flex flex-wrap items-center gap-1.5">
					<PlanStatusChip kind={status.kind} />
					{model.plan.location && model.plan.location.where !== "unknown" && (
						<PlanLocationChip location={model.plan.location} />
					)}
				</div>
				{text && (
					<p className="m-0 break-words text-[12.5px] [overflow-wrap:anywhere]">
						{text}
					</p>
				)}
			</div>
			{buttons.length > 0 && (
				<div className="flex flex-col items-end gap-1.5">
					<div className="flex flex-wrap justify-end gap-1.5">
						{buttons.map((kind) => (
							<Button
								key={kind}
								size="sm"
								variant={
									kind === primary
										? "default"
										: isPlanCommand(kind)
											? "outline"
											: "ghost"
								}
								title={routeOf(kind) ?? undefined}
								disabled={cooling.has(kind) || goesNowhere(kind)}
								onClick={() => run(kind)}
							>
								{i18n._(PLAN_BUTTON_LABELS[kind])}
							</Button>
						))}
					</div>
					{where && (
						<p className="m-0 text-[11px] text-muted-foreground">{where}</p>
					)}
					{buttons.some(startsASession) && (
						<StartLoadLine load={commands.startLoad} />
					)}
				</div>
			)}
		</section>
	);
}
