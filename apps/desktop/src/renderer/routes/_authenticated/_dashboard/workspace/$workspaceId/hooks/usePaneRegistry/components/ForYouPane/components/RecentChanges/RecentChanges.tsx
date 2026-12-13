import { useLingui } from "@lingui/react/macro";
import { formatClockTime } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { useState } from "react";
import type { RecentChange } from "../../utils/recentChanges";
import { ForYouCard } from "../ForYouCard";
import { TimelineNode } from "./components/TimelineNode";

const FIRST_LINES = 5;

interface RecentChangesProps {
	changes: ReadonlyArray<RecentChange>;
}

/** The last things that happened in the project, newest first, on a timeline. */
export function RecentChanges({ changes }: RecentChangesProps) {
	const { t, i18n } = useLingui();
	const [all, setAll] = useState(false);
	if (changes.length === 0) return null;
	const shown = all ? changes : changes.slice(0, FIRST_LINES);
	return (
		<ForYouCard
			title={t({ message: "Just happened" })}
			aside={
				changes.length > FIRST_LINES && (
					<Button
						size="xs"
						variant="ghost"
						className="text-muted-foreground"
						aria-expanded={all}
						onClick={() => setAll((current) => !current)}
					>
						{all ? t({ message: "Less" }) : t({ message: "All" })}
					</Button>
				)
			}
		>
			<ol className="m-0 list-none px-4 pt-2 pb-2.5">
				{shown.map((change) => (
					<li
						key={change.key}
						className="relative grid grid-cols-[44px_24px_minmax(0,1fr)] items-start gap-2 py-[5px] before:absolute before:top-7 before:-bottom-[5px] before:left-[63px] before:w-[1.5px] before:bg-border last:before:hidden"
					>
						<span className="pt-[3px] text-xs tabular-nums text-muted-foreground/80">
							{formatClockTime(change.at)}
						</span>
						<TimelineNode tone={change.tone} />
						<span className="min-w-0 pt-[3px] text-[13px]">
							{i18n._(change.message)}
						</span>
					</li>
				))}
			</ol>
		</ForYouCard>
	);
}
