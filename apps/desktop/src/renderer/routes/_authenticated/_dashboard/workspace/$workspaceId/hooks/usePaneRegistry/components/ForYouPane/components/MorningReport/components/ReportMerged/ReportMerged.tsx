import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { toneChipClass } from "../../../../../SessionsPane/utils/sessionTone";
import type { SessionReport } from "../../../../hooks/useSessionReports";

/** The PRs the report says came into dev. */
export function ReportMerged({
	merged,
	onReact,
}: {
	merged: SessionReport["sections"]["merged"];
	/** Puts "About PR …:" in the answer box; absent once the report is answered. */
	onReact?: (about: { kind: "pr"; name: string }) => void;
}) {
	const openUrl = electronTrpc.external.openUrl.useMutation();
	return (
		<ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
			{merged.map((item) => (
				<li
					key={item.pr}
					className="grid grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5"
				>
					{item.url?.startsWith("https://") ? (
						<button
							type="button"
							onClick={() => item.url && openUrl.mutate(item.url)}
							className="w-fit font-semibold tabular-nums text-sky-700 hover:underline dark:text-sky-400"
						>
							#{item.pr}
						</button>
					) : (
						<span className="font-semibold tabular-nums">#{item.pr}</span>
					)}
					<span className="truncate">{item.title}</span>
					<span className="flex items-center gap-1.5">
						{onReact && (
							<Button
								variant="ghost"
								size="xs"
								className="text-muted-foreground"
								onClick={() => onReact({ kind: "pr", name: `#${item.pr}` })}
							>
								<Trans>React</Trans>
							</Button>
						)}
						<span className={toneChipClass("ok")}>
							<span className="size-1.5 shrink-0 rounded-full bg-current" />
							<Trans>in dev</Trans>
						</span>
					</span>
				</li>
			))}
		</ul>
	);
}
