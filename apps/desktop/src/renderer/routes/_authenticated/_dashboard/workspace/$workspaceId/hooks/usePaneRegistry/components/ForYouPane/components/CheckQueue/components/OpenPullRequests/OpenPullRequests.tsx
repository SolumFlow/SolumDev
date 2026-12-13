import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { formatList } from "@superset/i18n/format";
import { useMemo } from "react";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { toneChipClass } from "../../../../../SessionsPane/utils/sessionTone";
import { usePhaseStatusText } from "../../../../hooks/usePhaseStatusText";
import { ForYouCard } from "../../../ForYouCard";
import { PullRequestRowAction } from "./components/PullRequestRowAction";
import {
	type OpenPullRequest,
	sortOpenPullRequests,
	toneOfPullRequest,
} from "./utils/sortOpenPullRequests";

interface OpenPullRequestsProps {
	items: readonly OpenPullRequest[];
	now: number;
	onOpenPlan?: (planKey: string) => void;
}

/** The open PRs of the project's plans: number, title, plan and phase, where each stands, and one thing to do. */
export function OpenPullRequests({
	items,
	now,
	onOpenPlan,
}: OpenPullRequestsProps) {
	const { t } = useLingui();
	const text = usePhaseStatusText();
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const sorted = useMemo(() => sortOpenPullRequests(items), [items]);
	if (sorted.length === 0) {
		return (
			<p className="text-xs text-muted-foreground">
				{t({ message: "No plan of this project has an open pull request." })}
			</p>
		);
	}
	const count = sorted.length;
	return (
		<ForYouCard title={t({ message: `Open pull requests · ${count}` })}>
			<ul className="m-0 grid list-none grid-cols-[52px_minmax(0,1fr)] gap-x-3 divide-y divide-border p-0 @[720px]:grid-cols-[52px_minmax(0,1fr)_auto_auto]">
				{sorted.map((item) => {
					const { pr } = item;
					const tone = toneOfPullRequest(item);
					const label = item.canMerge
						? t({ message: "green, ready to merge" })
						: pr.stage === "changes-requested"
							? text.stage[pr.stage]
							: text.checks[pr.checks];
					const phases =
						pr.phases.length > 0
							? t({
									message: plural(pr.phases.length, {
										one: `phase ${formatList(pr.phases.map(String))}`,
										other: `phases ${formatList(pr.phases.map(String))}`,
									}),
								})
							: null;
					const where = [item.planTitle, phases].filter(Boolean).join(" · ");
					const url = pr.url;
					return (
						<li
							key={`${pr.repo ?? ""}#${pr.number}`}
							className="col-span-full grid grid-cols-subgrid items-start gap-y-2 px-4 py-2.5 @[720px]:items-center"
						>
							{url?.startsWith("https://") ? (
								<button
									type="button"
									onClick={() => openUrl.mutate(url)}
									className="w-fit font-semibold tabular-nums text-sky-700 hover:underline dark:text-sky-400"
								>
									#{pr.number}
								</button>
							) : (
								<span className="font-semibold tabular-nums">#{pr.number}</span>
							)}
							<span className="flex min-w-0 flex-col gap-0.5">
								<span className="font-semibold [overflow-wrap:anywhere]">
									{pr.title ?? t({ message: `PR #${pr.number}` })}
								</span>
								{where &&
									(onOpenPlan ? (
										<button
											type="button"
											onClick={() => onOpenPlan(item.planKey)}
											className="w-fit max-w-full truncate text-left text-xs text-muted-foreground hover:text-foreground hover:underline"
										>
											{where}
										</button>
									) : (
										<span className="truncate text-xs text-muted-foreground">
											{where}
										</span>
									))}
							</span>
							<span className="col-start-2 @[720px]:col-start-auto @[720px]:justify-self-end">
								<span
									className={toneChipClass(
										tone,
										tone === "mute" ? "border-dashed" : undefined,
									)}
								>
									{tone !== "mute" && (
										<span className="size-1.5 shrink-0 rounded-full bg-current" />
									)}
									{label}
								</span>
							</span>
							<span className="col-start-2 empty:hidden @[720px]:col-start-auto @[720px]:justify-self-end">
								<PullRequestRowAction item={item} now={now} />
							</span>
						</li>
					);
				})}
			</ul>
		</ForYouCard>
	);
}
