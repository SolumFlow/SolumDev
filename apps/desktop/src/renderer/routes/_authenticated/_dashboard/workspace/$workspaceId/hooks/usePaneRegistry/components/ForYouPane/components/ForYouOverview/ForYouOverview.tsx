import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatClockTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { LuCircleCheck } from "react-icons/lu";
import type { ForYouAction } from "renderer/routes/_authenticated/_dashboard/hooks/useForYouActions";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import type { FirstThing, ForYouModel } from "../../utils/buildForYouModel";
import { PlanRow } from "../PlanRow";

interface ForYouOverviewProps {
	model: ForYouModel<ForYouAction, SessionQuestionSet>;
	now: number;
	asOf: { ref: string; fetchedAt: number | null } | null;
	plansState: "loading" | "ready" | "unavailable";
	onOpenPlan: (key: string) => void;
	onOpenThing: (thing: FirstThing<ForYouAction, SessionQuestionSet>) => void;
}

function thingTitle(
	thing: FirstThing<ForYouAction, SessionQuestionSet>,
): string {
	if (thing.kind === "action") return thing.action.title;
	const first = thing.set.questions[0] as { question?: string } | undefined;
	return first?.question ?? "";
}

/** One sentence, the three things that free the most work, and every plan as one row. */
export function ForYouOverview({
	model,
	now,
	asOf,
	plansState,
	onOpenPlan,
	onOpenThing,
}: ForYouOverviewProps) {
	const { t } = useLingui();
	const things = t({
		message: plural(model.waitingCount, {
			one: "# thing waits on you",
			other: "# things wait on you",
		}),
	});
	const inPlans = t({
		message: plural(model.waitingPlanCount, {
			one: "in # plan",
			other: "in # plans",
		}),
	});
	const quick = t({
		message: plural(model.quickCount, {
			one: "# of them takes ten minutes or less.",
			other: "# of them take ten minutes or less.",
		}),
	});

	return (
		<div className="flex flex-col gap-6">
			<header className="flex flex-col gap-1">
				<h1 className="m-0 text-xl font-semibold">
					<Trans>For you</Trans>
				</h1>
				{model.waitingCount === 0 ? (
					<p className="m-0 flex items-center gap-1.5 text-[13px] text-muted-foreground">
						<LuCircleCheck className="size-4 text-emerald-700 dark:text-emerald-400" />
						<Trans>Nothing waits on you.</Trans>
					</p>
				) : (
					<p className="m-0 text-[13px] text-muted-foreground">
						{[things, model.waitingPlanCount > 0 ? inPlans : null]
							.filter(Boolean)
							.join(" ")}
						. {model.quickCount > 0 ? quick : null}
					</p>
				)}
			</header>

			{model.first.length > 0 && (
				<section
					aria-labelledby="for-you-first"
					className="flex flex-col gap-2"
				>
					<h2
						id="for-you-first"
						className="m-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
					>
						<Trans>First this</Trans>
					</h2>
					<ul className="m-0 flex list-none flex-col overflow-hidden rounded-[10px] border border-amber-500/45 p-0 dark:border-amber-400/35">
						{model.first.map((thing) => {
							const blocks = thing.blocks;
							return (
								<li
									key={thing.id}
									className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-x-3 border-border border-b px-3.5 py-3 last:border-b-0"
								>
									<span className="text-[10.5px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
										{thing.kind === "action" ? (
											<Trans>Action</Trans>
										) : (
											<Trans>Question</Trans>
										)}
									</span>
									<span className="flex min-w-0 flex-col">
										<span className="truncate font-medium">
											{thingTitle(thing)}
										</span>
										<span className="truncate text-[11.5px] text-muted-foreground">
											{[
												thing.planTitle,
												thing.minutes !== null && thing.kind === "action"
													? t({
															message: plural(thing.minutes, {
																one: "# minute",
																other: "# minutes",
															}),
														})
													: null,
												blocks > 0 && thing.kind === "action"
													? t({
															message: plural(blocks, {
																one: "holds back # phase",
																other: "holds back # phases",
															}),
														})
													: null,
											]
												.filter(Boolean)
												.join(" · ")}
										</span>
									</span>
									<Button size="sm" onClick={() => onOpenThing(thing)}>
										<Trans>Open</Trans>
									</Button>
								</li>
							);
						})}
					</ul>
				</section>
			)}

			<section aria-labelledby="for-you-plans" className="flex flex-col gap-1">
				<h2
					id="for-you-plans"
					className="m-0 flex items-baseline gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
				>
					<Trans>Plans</Trans>
					{asOf && (
						<span className="font-normal normal-case tracking-normal">
							{asOf.fetchedAt
								? t({
										message: `as on ${asOf.ref} at ${formatClockTime(asOf.fetchedAt)}`,
									})
								: t({ message: `as on ${asOf.ref}` })}
						</span>
					)}
				</h2>
				{plansState === "unavailable" && (
					<output className="block rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
						<Trans>
							The host service did not give the plans. Actions and questions
							still show.
						</Trans>
					</output>
				)}
				{plansState === "ready" && model.plans.length === 0 && (
					<p className="m-0 py-3 text-xs text-muted-foreground">
						<Trans>No open plans found in plans/ of this project.</Trans>
					</p>
				)}
				<div className="flex flex-col">
					{model.plans.map((plan) => (
						<PlanRow
							key={plan.plan.key}
							model={plan}
							now={now}
							onOpen={() => onOpenPlan(plan.plan.key)}
						/>
					))}
				</div>
			</section>
		</div>
	);
}
