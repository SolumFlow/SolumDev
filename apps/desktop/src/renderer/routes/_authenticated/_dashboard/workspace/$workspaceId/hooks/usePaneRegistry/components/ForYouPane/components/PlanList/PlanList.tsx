import { Trans, useLingui } from "@lingui/react/macro";
import { formatClockTime } from "@superset/i18n/format";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import type { ModelPlan } from "../../utils/buildForYouModel";
import { PlanRow } from "../PlanRow";

interface PlanListProps {
	plans: ModelPlan<ForYouAction, SessionQuestionSet>[];
	now: number;
	asOf: { ref: string; fetchedAt: number | null } | null;
	plansState: "loading" | "ready" | "unavailable";
	onOpenPlan: (key: string) => void;
}

/** Every plan of the project, as of the base branch and the workspaces on top. */
export function PlanList({
	plans,
	now,
	asOf,
	plansState,
	onOpenPlan,
}: PlanListProps) {
	const { t } = useLingui();
	return (
		<section
			aria-label={t({ message: "Plans" })}
			className="flex flex-col gap-1"
		>
			{asOf && (
				<p className="m-0 text-[11px] text-muted-foreground">
					{asOf.fetchedAt
						? t({
								message: `as on ${asOf.ref} at ${formatClockTime(asOf.fetchedAt)}`,
							})
						: t({ message: `as on ${asOf.ref}` })}
				</p>
			)}
			{plansState === "unavailable" && (
				<output className="block rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
					<Trans>
						The host service did not give the plans. Actions and questions still
						show.
					</Trans>
				</output>
			)}
			{plansState === "ready" && plans.length === 0 && (
				<p className="m-0 py-3 text-xs text-muted-foreground">
					<Trans>No open plans found in plans/ of this project.</Trans>
				</p>
			)}
			<div className="flex flex-col">
				{plans.map((plan) => (
					<PlanRow
						key={plan.plan.key}
						model={plan}
						now={now}
						onOpen={() => onOpenPlan(plan.plan.key)}
					/>
				))}
			</div>
		</section>
	);
}
