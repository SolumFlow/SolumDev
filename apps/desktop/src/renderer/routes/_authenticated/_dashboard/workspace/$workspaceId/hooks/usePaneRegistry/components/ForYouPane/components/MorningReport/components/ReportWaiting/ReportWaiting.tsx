import { Trans } from "@lingui/react/macro";
import type { ReportWaitingItem } from "../../MorningReport";

/** What waits on the person: the title, the plan, and what is needed when the action says. */
export function ReportWaiting({ items }: { items: ReportWaitingItem[] }) {
	return (
		<ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
			{items.map((item) => (
				<li key={item.id} className="flex flex-col gap-1.5 px-4 py-3">
					<span className="flex min-w-0 items-center gap-2">
						<span
							aria-hidden
							className="size-2 shrink-0 rounded-full bg-orange-500"
						/>
						<span className="min-w-0 font-semibold text-sm">{item.text}</span>
					</span>
					{item.context && (
						<span className="pl-4 text-xs text-muted-foreground">
							{item.context}
						</span>
					)}
					{(item.needed || item.after) && (
						<dl className="m-0 grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-0.5 pl-4 text-[12.5px]">
							{item.needed && (
								<>
									<dt className="text-muted-foreground/70">
										<Trans>What is needed</Trans>
									</dt>
									<dd className="m-0">{item.needed}</dd>
								</>
							)}
							{item.after && (
								<>
									<dt className="text-muted-foreground/70">
										<Trans>After that</Trans>
									</dt>
									<dd className="m-0">{item.after}</dd>
								</>
							)}
						</dl>
					)}
				</li>
			))}
		</ul>
	);
}
