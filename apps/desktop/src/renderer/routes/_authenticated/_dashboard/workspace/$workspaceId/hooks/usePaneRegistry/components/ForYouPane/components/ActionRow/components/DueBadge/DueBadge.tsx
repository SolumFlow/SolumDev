import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { formatDate } from "@superset/i18n/format";
import { cn } from "@superset/ui/utils";
import { daysUntilDue } from "../../utils/daysUntilDue";

interface DueBadgeProps {
	due: string;
	now: number;
}

/** When an action has to be done; red once that day has passed. */
export function DueBadge({ due, now }: DueBadgeProps) {
	const { t } = useLingui();
	const days = daysUntilDue(due, now);
	const late = days !== null && days < 0;
	const date = new Date(now);
	date.setDate(date.getDate() + (days ?? 0));
	const text =
		days === null
			? due
			: late
				? t({
						message: plural(-days, {
							one: "# day late",
							other: "# days late",
						}),
					})
				: days === 0
					? t({ message: "due today" })
					: days === 1
						? t({ message: "due tomorrow" })
						: t({
								message: `due ${formatDate(date, { day: "numeric", month: "long" })}`,
							});
	return (
		<span
			className={cn(
				"shrink-0 rounded-full border px-2 py-px text-[11.5px] font-medium",
				late
					? "border-red-600/40 bg-red-600/10 text-red-700 dark:text-red-400"
					: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-400",
			)}
		>
			{text}
		</span>
	);
}
