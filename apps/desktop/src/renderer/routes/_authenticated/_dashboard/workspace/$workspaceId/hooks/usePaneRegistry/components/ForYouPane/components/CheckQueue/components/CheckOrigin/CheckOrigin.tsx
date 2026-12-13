import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { electronTrpc } from "renderer/lib/electron-trpc";
import type { CheckQueueLink } from "../../../../hooks/useCheckQueue";

const PR_CLASS =
	"shrink-0 font-semibold tabular-nums text-sky-700 hover:underline dark:text-sky-400";

/** Where a check comes from: its pull request when there is one, else its branch. */
export function CheckOrigin({
	branch,
	link,
	pr: prNumber = null,
}: {
	branch: string | null;
	link: CheckQueueLink | undefined;
	/** The PR the finished attempt names, for when the queue links none. */
	pr?: number | null;
}) {
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const pr = link?.pullRequest;
	if (pr) {
		return (
			<Tooltip>
				<TooltipTrigger asChild>
					<button
						type="button"
						className={PR_CLASS}
						onClick={() => {
							if (pr.url.startsWith("https://")) openUrl.mutate(pr.url);
						}}
					>
						#{pr.number}
					</button>
				</TooltipTrigger>
				<TooltipContent>{pr.title}</TooltipContent>
			</Tooltip>
		);
	}
	if (prNumber !== null) {
		return (
			<span className="shrink-0 font-semibold tabular-nums">#{prNumber}</span>
		);
	}
	if (!branch) return null;
	return (
		<span className="min-w-0 truncate font-mono text-[11px] text-muted-foreground">
			{branch}
		</span>
	);
}
