import { Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";

interface ReportSectionProps {
	title: ReactNode;
	/** Nothing to show: the section still stands, so the user knows it was looked at. */
	empty: boolean;
	children?: ReactNode;
}

/** One fixed heading of a report, with its lines or "Nothing". */
export function ReportSection({ title, empty, children }: ReportSectionProps) {
	return (
		<section className="flex flex-col gap-1.5">
			<h3 className="m-0 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
				{title}
			</h3>
			{empty ? (
				<p className="m-0 text-xs text-muted-foreground">
					<Trans>Nothing</Trans>
				</p>
			) : (
				children
			)}
		</section>
	);
}
