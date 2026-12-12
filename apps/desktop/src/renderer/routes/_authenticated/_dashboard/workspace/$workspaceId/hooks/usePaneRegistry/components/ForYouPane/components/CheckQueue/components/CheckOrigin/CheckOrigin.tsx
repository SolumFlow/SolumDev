import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { electronTrpc } from "renderer/lib/electron-trpc";
import type { CheckQueueLink } from "../../../../hooks/useCheckQueue";

/** Where a check comes from: its pull request when there is one, else its branch. */
export function CheckOrigin({
	branch,
	link,
}: {
	branch: string | null;
	link: CheckQueueLink | undefined;
}) {
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const pr = link?.pullRequest;
	if (pr) {
		return (
			<Tooltip>
				<TooltipTrigger asChild>
					<button
						type="button"
						className="shrink-0 font-medium tabular-nums text-foreground hover:underline"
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
	if (!branch) return <span className="text-muted-foreground">—</span>;
	return (
		<span className="min-w-0 truncate font-mono text-[11px] text-muted-foreground">
			{branch}
		</span>
	);
}
