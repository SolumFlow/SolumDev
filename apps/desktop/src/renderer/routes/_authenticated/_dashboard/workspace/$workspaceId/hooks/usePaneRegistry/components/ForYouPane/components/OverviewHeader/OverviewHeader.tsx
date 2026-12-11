import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import type { ForYouModel } from "../../utils/buildForYouModel";

interface OverviewHeaderProps {
	projectName: string | null;
	model: Pick<
		ForYouModel<never, never>,
		"waitingCount" | "waitingPlanCount" | "quickCount"
	>;
}

/** The tab's title and, in one sentence, how much waits on the user. */
export function OverviewHeader({ projectName, model }: OverviewHeaderProps) {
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
