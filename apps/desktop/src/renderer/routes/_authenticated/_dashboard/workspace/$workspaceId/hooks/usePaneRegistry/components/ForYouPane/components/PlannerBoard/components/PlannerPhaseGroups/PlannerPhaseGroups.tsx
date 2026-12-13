import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { type KeyboardEvent, useRef } from "react";
import type { PlannerPhase } from "../../../../hooks/usePlannerBoard";
import { usePlannerReasonText } from "../../../../hooks/usePlannerReasonText";
import { ToneChip } from "../../../ToneChip";

interface PlannerPhaseGroupsProps {
	phases: PlannerPhase[];
	selected: string | null;
	onSelect: (key: string) => void;
	onOpen: (key: string) => void;
}

const GROUP_ORDER = ["running", "queue", "unattended"] as const;

const toneOf = (phase: PlannerPhase) =>
	phase.group === "running"
		? ("busy" as const)
		: phase.decision === "start" || phase.decision === "resume"
			? ("go" as const)
			: phase.decision === "needs-review"
				? ("you" as const)
				: ("mute" as const);

/** Running phases, the queue in the planner's order, and work without a building session. */
export function PlannerPhaseGroups({
	phases,
	selected,
	onSelect,
	onOpen,
}: PlannerPhaseGroupsProps) {
	const { t } = useLingui();
	const words = usePlannerReasonText();
	const list = useRef<HTMLDivElement>(null);
	const titles: Record<(typeof GROUP_ORDER)[number], string> = {
		running: t({ message: "Running" }),
		queue: t({
			message: "Queue",
			context: "planner group of phases waiting their turn",
		}),
		unattended: t({ message: "Without a building session" }),
	};
	const ordered = GROUP_ORDER.map((group) => ({
		group,
		phases: phases
			.filter((phase) => phase.group === group)
			.sort(
				(a, b) =>
					(a.order ?? 999) - (b.order ?? 999) || a.key.localeCompare(b.key),
			),
	})).filter((entry) => entry.phases.length > 0);
	const flat = ordered.flatMap((entry) =>
		entry.phases.map((phase) => phase.key),
	);

	const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, from: string) => {
		if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
		event.preventDefault();
		const at = flat.indexOf(from);
		const next =
			flat[
				Math.min(
					flat.length - 1,
					Math.max(0, at + (event.key === "ArrowDown" ? 1 : -1)),
				)
			];
		if (!next) return;
		onSelect(next);
		list.current
			?.querySelector<HTMLButtonElement>(`[data-key="${CSS.escape(next)}"]`)
			?.focus();
	};

	if (flat.length === 0) {
		return (
			<p className="m-0 px-4 py-3 text-muted-foreground">
				{t({
					message:
						"No open phases: the projects the planner reads have nothing left to do.",
				})}
			</p>
		);
	}
	return (
		<div ref={list} className="flex flex-col gap-3 px-2 py-2">
			{ordered.map((entry) => (
				<section key={entry.group} aria-label={titles[entry.group]}>
					<h3 className="m-0 px-2 pb-1 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
						{titles[entry.group]}
					</h3>
					<ul className="m-0 flex list-none flex-col gap-0.5 p-0">
						{entry.phases.map((phase) => {
							const reason = words.reason(phase.reason);
							const name = `${phase.planId} · ${phase.phaseId}`;
							return (
								<li key={phase.key}>
									<button
										type="button"
										data-key={phase.key}
										aria-current={phase.key === selected}
										onClick={() => onSelect(phase.key)}
										onKeyDown={(event) => {
											if (event.key === "Enter") onOpen(phase.key);
											else onKeyDown(event, phase.key);
										}}
										className={cn(
											"flex w-full min-w-0 items-center gap-2.5 rounded-md px-2 py-1.5 text-left outline-none",
											"hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
											phase.key === selected && "bg-accent",
										)}
									>
										<ToneChip tone={toneOf(phase)}>
											{words.decision(phase.decision)}
										</ToneChip>
										<span className="shrink-0 font-medium" title={phase.key}>
											{name}
										</span>
										<span
											className="min-w-0 flex-1 truncate text-muted-foreground"
											title={reason}
										>
											{reason}
										</span>
										<span
											className="shrink-0 text-muted-foreground"
											title={phase.projectId}
										>
											{phase.projectId}
										</span>
									</button>
								</li>
							);
						})}
					</ul>
				</section>
			))}
		</div>
	);
}
