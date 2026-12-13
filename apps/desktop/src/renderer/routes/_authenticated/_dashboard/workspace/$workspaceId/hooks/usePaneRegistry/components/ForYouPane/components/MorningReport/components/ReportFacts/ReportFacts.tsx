import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { formatClockTime, formatList } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { type ReactNode, useState } from "react";
import type { IconType } from "react-icons";
import { LuCheck, LuCircleX, LuClock, LuGitMerge } from "react-icons/lu";
import { usePhaseStatusText } from "../../../../hooks/usePhaseStatusText";
import type { SessionReport } from "../../../../hooks/useSessionReports";
import type { PullRequestStatus } from "../../../../utils/phaseStatus";
import type { ReportAbout } from "../../utils/reportLines";
import { ReportMerged } from "../ReportMerged";

export interface ReportPullRequest {
	pr: PullRequestStatus;
	planTitle: string | null;
	/** Green on the head shown, and the voorman would merge it. */
	canMerge: boolean;
	/** Red, and no session repairs it yet. */
	onRepair?: () => void;
}

/** More red PRs than this are one line with a way to the checks, not a line each. */
const MAX_RED_LINES = 2;

const WAITS_ON_A_CHECK: ReadonlySet<ReportPullRequest["pr"]["checks"]> =
	new Set(["running", "queued", "outstanding", "missing"]);

interface Fact {
	key: string;
	icon: IconType | null;
	iconClass: string;
	lead: string;
	text: ReactNode;
	action?: ReactNode;
	below?: ReactNode;
}

interface ReportFactsProps {
	report: SessionReport;
	/** Open PRs of the project's plans, as they stand now. */
	pullRequests: ReportPullRequest[];
	/** Green PRs the voorman would merge, in his order. */
	greenNumbers: number[];
	/** When the voorman's next round is, if he said so. */
	nextRoundAt: number | null;
	waitingCount: number;
	onShowWaiting: () => void;
	onShowChecks?: () => void;
	/** Puts "About …:" in the answer box; absent once the report is answered. */
	onReact?: (about: ReportAbout) => void;
}

/** The report in at most a handful of lines: what went to dev, what is red and why, what is ready, what waits, and what is yours. */
export function ReportFacts({
	report,
	pullRequests,
	greenNumbers,
	nextRoundAt,
	waitingCount,
	onShowWaiting,
	onShowChecks,
	onReact,
}: ReportFactsProps) {
	const { t } = useLingui();
	const text = usePhaseStatusText();
	const [showMerged, setShowMerged] = useState(false);
	const { merged, checks } = report.sections;
	const red = pullRequests.filter((item) => item.pr.checks === "failed");
	const waitingOnACheck = pullRequests.filter(
		(item) => !item.canMerge && WAITS_ON_A_CHECK.has(item.pr.checks),
	);
	const numbers = (list: number[]) =>
		formatList(list.map((number) => `#${number}`));
	const causeOf = ({ pr }: ReportPullRequest): string | null => {
		const written = checks.find(
			(check) =>
				check.pr === pr.number && check.outcome === "failed" && check.cause,
		)?.cause;
		const failure = pr.failures[0];
		return (
			written ?? failure?.cause ?? (failure ? text.failure(failure) : null)
		);
	};
	const showChecks = (label: string) =>
		onShowChecks && (
			<Button variant="ghost" size="xs" onClick={onShowChecks}>
				{label}
			</Button>
		);

	const facts: Fact[] = [];
	if (merged.length > 0) {
		facts.push({
			key: "merged",
			icon: LuGitMerge,
			iconClass: "text-violet-600 dark:text-violet-400",
			lead: t({
				message: plural(merged.length, {
					one: "To dev: # pull request.",
					other: "To dev: # pull requests.",
				}),
			}),
			text: null,
			action: (
				<Button
					variant="ghost"
					size="xs"
					aria-expanded={showMerged}
					onClick={() => setShowMerged((current) => !current)}
				>
					{showMerged ? <Trans>Hide</Trans> : <Trans>Show</Trans>}
				</Button>
			),
			below: showMerged && (
				<div className="mt-2 rounded-lg border border-border">
					<ReportMerged merged={merged} onReact={onReact} />
				</div>
			),
		});
	}
	if (red.length > MAX_RED_LINES) {
		facts.push({
			key: "red",
			icon: LuCircleX,
			iconClass: "text-red-600",
			lead: t({
				message: plural(red.length, {
					one: "Red: # pull request.",
					other: "Red: # pull requests.",
				}),
			}),
			text: numbers(red.map((item) => item.pr.number)),
			action: showChecks(t({ message: "Look" })),
		});
	} else {
		for (const item of red) {
			const number = item.pr.number;
			const title = item.pr.title;
			facts.push({
				key: `red-${item.pr.repo ?? ""}-${number}`,
				icon: LuCircleX,
				iconClass: "text-red-600",
				lead: title
					? t({ message: `Red: #${number} ${title}.` })
					: t({ message: `Red: #${number}.` }),
				text: causeOf(item),
				action: item.onRepair && (
					<Button variant="outline" size="xs" onClick={item.onRepair}>
						<Trans>Have it fixed</Trans>
					</Button>
				),
			});
		}
	}
	if (greenNumbers.length > 0) {
		const list = numbers(greenNumbers);
		facts.push({
			key: "green",
			icon: LuCheck,
			iconClass: "text-emerald-600",
			lead: t({
				message: plural(greenNumbers.length, {
					one: `Green and ready: # pull request (${list}).`,
					other: `Green and ready: # pull requests (${list}).`,
				}),
			}),
			text:
				nextRoundAt === null
					? t({
							message:
								"The voorman merges on his next round, or you do it now.",
						})
					: t({
							message: `The voorman merges around ${formatClockTime(nextRoundAt)}, or you do it now.`,
						}),
		});
	}
	if (waitingOnACheck.length > 0) {
		facts.push({
			key: "waiting-on-a-check",
			icon: LuClock,
			iconClass: "text-sky-600 dark:text-sky-400",
			lead: t({
				message: plural(waitingOnACheck.length, {
					one: "Waiting on a check: # pull request.",
					other: "Waiting on a check: # pull requests.",
				}),
			}),
			text: numbers(waitingOnACheck.map((item) => item.pr.number)),
			action: showChecks(t({ message: "Show the queue" })),
		});
	}
	if (waitingCount > 0) {
		facts.push({
			key: "yours",
			icon: null,
			iconClass: "bg-orange-500",
			lead: t({
				message: plural(waitingCount, {
					one: "Yours: # thing.",
					other: "Yours: # things.",
				}),
			}),
			text: t({ message: "At the top, with the answers next to each one." }),
			action: (
				<Button variant="ghost" size="xs" onClick={onShowWaiting}>
					<Trans>Go there</Trans>
				</Button>
			),
		});
	}

	const nothingToDo =
		red.length === 0 &&
		greenNumbers.length === 0 &&
		waitingOnACheck.length === 0 &&
		waitingCount === 0;
	const failedRuns = checks.some((check) => check.outcome === "failed");
	return (
		<ul className="m-0 flex list-none flex-col px-4 pt-1 pb-3">
			{facts.map((fact) => {
				const Icon = fact.icon;
				return (
					<li
						key={fact.key}
						className="border-b border-border py-2 text-[13.5px] last:border-b-0"
					>
						<div className="grid grid-cols-[22px_minmax(0,1fr)_auto] items-start gap-2">
							<span className="flex h-5 items-center justify-center">
								{Icon ? (
									<Icon aria-hidden className={cn("size-4", fact.iconClass)} />
								) : (
									<span
										aria-hidden
										className={cn("size-2 rounded-full", fact.iconClass)}
									/>
								)}
							</span>
							<span className="min-w-0 break-words">
								<b className="font-semibold">{fact.lead}</b>
								{fact.text && <> {fact.text}</>}
							</span>
							{fact.action && (
								<span className="flex shrink-0 items-center gap-1">
									{fact.action}
								</span>
							)}
						</div>
						{fact.below}
					</li>
				);
			})}
			{nothingToDo && (
				<li className="grid grid-cols-[22px_minmax(0,1fr)] items-start gap-2 py-2 text-[13.5px]">
					<span className="flex h-5 items-center justify-center">
						<LuCheck aria-hidden className="size-4 text-emerald-600" />
					</span>
					<span>
						{failedRuns ? (
							<Trans>Nothing to do: no pull request is red or waits.</Trans>
						) : (
							<Trans>All green. Nothing to do.</Trans>
						)}
					</span>
				</li>
			)}
		</ul>
	);
}
