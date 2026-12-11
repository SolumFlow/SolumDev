import { useLingui } from "@lingui/react/macro";
import { formatCompactRelativeTime } from "@superset/i18n/format";
import { LuChevronDown, LuChevronRight } from "react-icons/lu";
import { OverviewCard } from "../../../OverviewCard";
import type { RecentChange } from "../../utils/recentChanges";

interface RecentChangesProps {
	changes: ReadonlyArray<RecentChange>;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	now: number;
}

/** The last few things that happened in the project, newest first. */
export function RecentChanges({
	changes,
	open,
	onOpenChange,
	now,
}: RecentChangesProps) {
	const { t, i18n } = useLingui();
	if (changes.length === 0) return null;
	const Chevron = open ? LuChevronDown : LuChevronRight;
	return (
		<OverviewCard
			label={t({ message: "Just happened" })}
			title={
				<button
					type="button"
					aria-expanded={open}
					onClick={() => onOpenChange(!open)}
					className="inline-flex items-center gap-1 rounded-sm uppercase hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
				>
					<Chevron aria-hidden className="size-3" />
					{t({ message: "Just happened" })}
				</button>
			}
			count={changes.length}
		>
			{open && (
				<ul className="m-0 list-none p-0">
					{changes.map((change) => (
						<li
							key={change.key}
							className="flex items-baseline gap-3 border-border border-b px-3 py-1.5 text-xs last:border-b-0"
						>
							<span className="min-w-0 flex-1 truncate">
								{i18n._(change.message)}
							</span>
							<span className="shrink-0 tabular-nums text-muted-foreground">
								{formatCompactRelativeTime(Math.min(change.at, now), now)}
							</span>
						</li>
					))}
				</ul>
			)}
		</OverviewCard>
	);
}
