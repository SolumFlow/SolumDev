import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { formatList } from "@superset/i18n/format";
import { cn } from "@superset/ui/utils";
import type { OverviewCounts } from "../../utils/overviewCounts";

interface OverviewSentenceProps {
	counts: OverviewCounts;
	/** Phases the planner would start now; said only while nothing runs. */
	startable?: number;
}

/** What is going on, in one sentence: what waits on the user, what runs, what is red. A count of zero is left out. */
export function OverviewSentence({
	counts,
	startable = 0,
}: OverviewSentenceProps) {
	const { t } = useLingui();
	const { mockUps, actions, working, running, queued, red } = counts;
	const waiting = mockUps + actions;
	const waitingList = formatList(
		[
			mockUps > 0
				? t({
						message: plural(mockUps, { one: "# mock-up", other: "# mock-ups" }),
					})
				: null,
			actions > 0
				? t({
						message: plural(actions, { one: "# action", other: "# actions" }),
					})
				: null,
		].filter((part): part is string => part !== null),
	);
	const moving = [
		working > 0
			? t({
					message: plural(working, {
						one: "# session works",
						other: "# sessions work",
					}),
				})
			: null,
		running > 0
			? t({
					message: plural(running, {
						one: "# check runs",
						other: "# checks run",
					}),
				})
			: null,
		queued > 0
			? t({
					message: plural(queued, {
						one: "# check waits its turn",
						other: "# checks wait their turn",
					}),
				})
			: null,
	].filter((part): part is string => part !== null);
	const movingList = formatList(moving, { type: "unit", style: "short" });
	return (
		<p className="m-0 mt-2 max-w-[72ch] text-[14.5px] leading-normal">
			<span
				className={cn(
					waiting > 0 && "font-semibold text-orange-700 dark:text-orange-400",
				)}
			>
				{waiting > 0
					? t({
							message: plural(waiting, {
								one: `${waitingList} waits on you.`,
								other: `${waitingList} wait on you.`,
							}),
						})
					: t({ message: "Nothing waits on you." })}
			</span>{" "}
			<span className={cn(moving.length === 0 && "font-semibold")}>
				{moving.length > 0
					? t({ message: `${movingList}.` })
					: t({ message: "Nothing runs now." })}
			</span>
			{moving.length === 0 && startable > 0 && (
				<>
					{" "}
					<span>
						{t({
							message: plural(startable, {
								one: "# phase can start.",
								other: "# phases can start.",
							}),
						})}
					</span>
				</>
			)}
			{red > 0 && (
				<>
					{" "}
					<span className="font-semibold text-red-600 dark:text-red-400">
						{t({
							message: plural(red, {
								one: "# check is red.",
								other: "# checks are red.",
							}),
						})}
					</span>
				</>
			)}
		</p>
	);
}
