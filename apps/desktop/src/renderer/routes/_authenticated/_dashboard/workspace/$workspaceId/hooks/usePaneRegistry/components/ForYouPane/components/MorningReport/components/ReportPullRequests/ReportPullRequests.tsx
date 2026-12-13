import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { formatList } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { electronTrpc } from "renderer/lib/electron-trpc";
import {
	type SessionTone,
	toneChipClass,
} from "../../../../../SessionsPane/utils/sessionTone";
import { usePhaseStatusText } from "../../../../hooks/usePhaseStatusText";
import type { PullRequestStatus } from "../../../../utils/phaseStatus";

export interface ReportPullRequest {
	pr: PullRequestStatus;
	planTitle: string | null;
	/** Green on the head shown, and the voorman would merge it. */
	canMerge: boolean;
	/** Red, and no session repairs it yet. */
	onRepair?: () => void;
}

function toneOf(item: ReportPullRequest): SessionTone {
	const { pr } = item;
	if (pr.checks === "failed") return "bad";
	if (item.canMerge) return "ok";
	if (pr.stage === "changes-requested") return "you";
	switch (pr.checks) {
		case "passed":
			return "ok";
		case "running":
		case "queued":
		case "outstanding":
			return "info";
		default:
			return "mute";
	}
}

/** Open PRs as table rows: the number, the title and its plan, and where the PR stands. */
export function ReportPullRequests({ items }: { items: ReportPullRequest[] }) {
	const { t } = useLingui();
	const text = usePhaseStatusText();
	const openUrl = electronTrpc.external.openUrl.useMutation();
	return (
		<ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
			{items.map((item) => {
				const { pr } = item;
				const tone = toneOf(item);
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
				const url = pr.url;
				return (
					<li
						key={`${pr.repo ?? ""}#${pr.number}`}
						className="grid grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5"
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
						<span className="flex min-w-0 flex-col">
							<span className="truncate font-semibold">
								{pr.title ?? t({ message: `PR #${pr.number}` })}
							</span>
							<span className="truncate text-xs text-muted-foreground">
								{[item.planTitle, phases].filter(Boolean).join(" · ")}
							</span>
						</span>
						<span className="flex flex-col items-end gap-1">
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
							{item.onRepair && (
								<Button variant="outline" size="xs" onClick={item.onRepair}>
									{t({ message: "Have it fixed" })}
								</Button>
							)}
						</span>
					</li>
				);
			})}
		</ul>
	);
}
