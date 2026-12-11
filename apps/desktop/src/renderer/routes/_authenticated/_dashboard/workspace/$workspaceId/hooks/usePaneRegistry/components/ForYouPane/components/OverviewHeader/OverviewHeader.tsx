import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatElapsed } from "@superset/i18n/format";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import type { LiveUpdates } from "../../hooks/useLiveUpdates";
import type { ForYouModel } from "../../utils/buildForYouModel";

interface OverviewHeaderProps {
	projectName: string | null;
	model: Pick<
		ForYouModel<never, never>,
		"waitingCount" | "waitingPlanCount" | "quickCount"
	>;
	live?: LiveUpdates;
	now?: number;
}

/** The tab's title and, in one sentence, how much waits on the user. */
export function OverviewHeader({
	projectName,
	model,
	live,
	now = Date.now(),
}: OverviewHeaderProps) {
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
		<header className="flex flex-col gap-1">
			<h1 className="m-0 text-xl font-semibold">
				<Trans>For you</Trans>
				{projectName && (
					<span className="font-normal text-muted-foreground">
						{" "}
						· {projectName}
					</span>
				)}
				{live?.connected && (
					<Tooltip delayDuration={300}>
						<TooltipTrigger asChild>
							<span className="ml-2 inline-flex translate-y-[-2px] items-center gap-1 rounded-full border border-green-600/40 px-1.5 align-middle text-[10.5px] font-medium text-green-700 dark:text-green-400">
								<span
									aria-hidden
									className="size-1.5 rounded-full bg-current"
								/>
								<Trans context="updates as they happen">live</Trans>
							</span>
						</TooltipTrigger>
						<TooltipContent>
							{live.lastChangeAt
								? t({
										message: `Last change ${formatElapsed(live.lastChangeAt, now)} ago`,
									})
								: t({ message: "Updates as soon as a session writes" })}
						</TooltipContent>
					</Tooltip>
				)}
			</h1>
			{model.waitingCount > 0 && (
				<p className="m-0 text-[13px] text-muted-foreground">
					{[things, model.waitingPlanCount > 0 ? inPlans : null]
						.filter(Boolean)
						.join(" ")}
					. {model.quickCount > 0 ? quick : null}
				</p>
			)}
		</header>
	);
}
