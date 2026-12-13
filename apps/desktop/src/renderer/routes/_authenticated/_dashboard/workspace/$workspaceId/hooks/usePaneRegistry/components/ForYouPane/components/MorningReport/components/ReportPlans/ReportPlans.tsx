import { PhaseBar } from "../../../PhaseBar";
import { PlanStatusChip } from "../../../PlanStatusChip";
import type { ReportPlan } from "../../MorningReport";

/** A short list of plans: title, a block per phase, how many are done, and the status. */
export function ReportPlans({
	plans,
	onOpenPlan,
}: {
	plans: ReportPlan[];
	onOpenPlan?: (key: string) => void;
}) {
	return (
		<ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
			{plans.map((plan) => {
				const total = plan.phases?.length ?? 0;
				const done =
					plan.phases?.filter((phase) => phase.state === "done").length ?? 0;
				return (
					<li
						key={plan.key}
						className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-4 py-2.5"
					>
						{onOpenPlan ? (
							<button
								type="button"
								onClick={() => onOpenPlan(plan.key)}
								className="min-w-0 truncate rounded text-left font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
							>
								{plan.title}
							</button>
						) : (
							<span className="min-w-0 truncate font-semibold">
								{plan.title}
							</span>
						)}
						<PlanStatusChip kind={plan.kind} />
						{total > 0 && (
							<span className="col-span-full flex items-center gap-2">
								<PhaseBar
									phases={plan.phases ?? []}
									className="min-w-0 max-w-[220px] flex-1"
								/>
								<span className="text-xs tabular-nums text-muted-foreground">
									{done}/{total}
								</span>
							</span>
						)}
					</li>
				);
			})}
		</ul>
	);
}
