import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
	formatDateTime,
	formatList,
	formatNumber,
} from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import {
	LuBan,
	LuCheck,
	LuCircleHelp,
	LuCircleX,
	LuClipboardList,
	LuEraser,
	LuGitMerge,
	LuMoon,
	LuRocket,
	LuTrendingUp,
} from "react-icons/lu";
import { electronTrpc } from "renderer/lib/electron-trpc";
import type { SessionReport } from "../../../../hooks/useSessionReports";
import type {
	ReportLineModel,
	ReportOutcome,
	reportLines,
} from "../../utils/reportLines";

type Sections = SessionReport["sections"];

interface FactAction {
	label: string;
	onClick: () => void;
	disabled?: boolean;
}

interface Fact {
	key: string;
	icon: IconType | null;
	iconClass: string;
	lead: ReactNode;
	text: ReactNode;
	action?: FactAction;
	about?: ReportLineModel["about"];
}

const OUTCOME_ICON: Record<
	ReportOutcome,
	{ icon: IconType; className: string }
> = {
	passed: { icon: LuCheck, className: "text-emerald-600" },
	failed: { icon: LuCircleX, className: "text-red-600" },
	cancelled: { icon: LuBan, className: "text-muted-foreground" },
	unknown: { icon: LuCircleHelp, className: "text-muted-foreground" },
};

interface ReportFactsProps {
	report: SessionReport;
	lines: ReturnType<typeof reportLines>;
	redCount: number;
	greenNumbers: number[];
	waitingCount: number;
	onRepair?: () => void;
	repairing: boolean;
	onShowWaiting: () => void;
	onShowChecks?: () => void;
	onOpenPlan?: (planKey: string) => void;
	/** Puts "About …:" in the answer box; absent once the report is answered. */
	onReact?: (about: NonNullable<ReportLineModel["about"]>) => void;
}

function numbersText(numbers: number[]): string {
	return formatList(numbers.map((number) => `#${number}`));
}

/** The lines of a report: what happened, with the small button that goes with each. */
export function ReportFacts({
	report,
	lines,
	redCount,
	greenNumbers,
	waitingCount,
	onRepair,
	repairing,
	onShowWaiting,
	onShowChecks,
	onOpenPlan,
	onReact,
}: ReportFactsProps) {
	const { t } = useLingui();
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const sections: Sections = report.sections;
	const link = (item: ReportLineModel, label: string): ReactNode =>
		item.link ? (
			<button
				type="button"
				className="text-left hover:underline"
				onClick={() => item.link && openUrl.mutate(item.link)}
			>
				{label}
			</button>
		) : (
			label
		);
	const detailOf = (item: ReportLineModel): ReactNode => {
		const minutes =
			item.minutes === null
				? null
				: formatNumber(item.minutes, {
						style: "unit",
						unit: "minute",
						unitDisplay: "short",
						maximumFractionDigits: 0,
					});
		const detail = [item.detail, minutes].filter(Boolean).join(" · ");
		return detail ? (
			<span className="ml-1.5 text-xs text-muted-foreground">{detail}</span>
		) : null;
	};

	const facts: Fact[] = [];
	if (report.summary) {
		const period = report.period
			? `${formatDateTime(Date.parse(report.period.from))} – ${formatDateTime(Date.parse(report.period.until))}`
			: null;
		facts.push({
			key: "summary",
			icon: LuClipboardList,
			iconClass: "text-muted-foreground",
			lead: null,
			text: (
				<>
					{report.summary}
					{period && (
						<span className="ml-1.5 text-xs text-muted-foreground">
							{period}
						</span>
					)}
				</>
			),
		});
	}
	if (sections.merged.length > 0) {
		const count = sections.merged.length;
		facts.push({
			key: "merged",
			icon: LuGitMerge,
			iconClass: "text-violet-600 dark:text-violet-400",
			lead: t({
				message: plural(count, {
					one: "# PR came into dev:",
					other: "# PRs came into dev:",
				}),
			}),
			text: lines.merged.map((item, index) => (
				<span key={item.key}>
					{index > 0 && " "}
					{link(item, item.text)}
				</span>
			)),
		});
	}
	if (redCount > 0) {
		facts.push({
			key: "red",
			icon: LuCircleX,
			iconClass: "text-red-600",
			lead: t({
				message: plural(redCount, {
					one: "# PR is red.",
					other: "# PRs are red.",
				}),
			}),
			text: t({ message: "No session repairs it yet." }),
			action: onRepair
				? {
						label: t({ message: "Have it fixed" }),
						disabled: repairing,
						onClick: onRepair,
					}
				: undefined,
		});
	}
	if (greenNumbers.length > 0) {
		facts.push({
			key: "green",
			icon: LuCheck,
			iconClass: "text-emerald-600",
			lead: t({
				message: plural(greenNumbers.length, {
					one: "# PR is green and ready to merge:",
					other: "# PRs are green and ready to merge:",
				}),
			}),
			text: numbersText(greenNumbers),
		});
	}
	lines.checks.forEach((item, index) => {
		const { icon, className } = OUTCOME_ICON[item.outcome ?? "unknown"];
		facts.push({
			key: item.key,
			icon,
			iconClass: className,
			lead: link(item, item.text),
			text: detailOf(item),
			about: item.about,
			action:
				index === 0 && onShowChecks
					? { label: t({ message: "Show the queue" }), onClick: onShowChecks }
					: undefined,
		});
	});
	for (const item of lines.release) {
		facts.push({
			key: item.key,
			icon: LuRocket,
			iconClass: "text-emerald-600",
			lead: null,
			text: (
				<>
					{link(item, item.text)}
					{detailOf(item)}
				</>
			),
		});
	}
	lines.plans.forEach((item, index) => {
		const planKey = sections.plans[index]?.planKey;
		facts.push({
			key: item.key,
			icon: LuTrendingUp,
			iconClass: "text-muted-foreground",
			lead: item.text,
			text: detailOf(item),
			about: item.about,
			action:
				planKey && onOpenPlan
					? {
							label: t({ message: "Open plan" }),
							onClick: () => onOpenPlan(planKey),
						}
					: undefined,
		});
	});
	for (const item of lines.night) {
		facts.push({
			key: item.key,
			icon: LuMoon,
			iconClass: "text-muted-foreground",
			lead: null,
			text: (
				<>
					{link(item, item.text)}
					{detailOf(item)}
				</>
			),
		});
	}
	for (const item of lines.cleanedUp) {
		facts.push({
			key: item.key,
			icon: LuEraser,
			iconClass: "text-muted-foreground",
			lead: null,
			text: (
				<>
					{link(item, item.text)}
					{detailOf(item)}
				</>
			),
		});
	}
	if (waitingCount > 0) {
		facts.push({
			key: "waiting",
			icon: null,
			iconClass: "bg-orange-500",
			lead: t({
				message: plural(waitingCount, {
					one: "# thing waits on you.",
					other: "# things wait on you.",
				}),
			}),
			text: t({ message: "Below is what each one needs." }),
			action: {
				label: t({ message: "Show the cards" }),
				onClick: onShowWaiting,
			},
		});
	}

	if (facts.length === 0) {
		return (
			<p className="m-0 px-4 py-3 text-xs text-muted-foreground">
				<Trans>Nothing to report.</Trans>
			</p>
		);
	}
	return (
		<ul className="m-0 flex list-none flex-col px-4 pt-1 pb-3">
			{facts.map((fact) => {
				const Icon = fact.icon;
				const about = fact.about;
				return (
					<li
						key={fact.key}
						className="group grid grid-cols-[22px_minmax(0,1fr)_auto] items-start gap-2 border-b border-border py-2 text-[13.5px] last:border-b-0"
					>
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
						<span className="min-w-0">
							{fact.lead && <b className="font-semibold">{fact.lead} </b>}
							{fact.text}
						</span>
						<span className="flex shrink-0 items-center gap-1">
							{about && onReact && (
								<Button
									variant="ghost"
									size="xs"
									className="text-muted-foreground opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"
									onClick={() => onReact(about)}
								>
									<Trans>React</Trans>
								</Button>
							)}
							{fact.action && (
								<Button
									variant="outline"
									size="xs"
									disabled={fact.action.disabled}
									onClick={fact.action.onClick}
								>
									{fact.action.label}
								</Button>
							)}
						</span>
					</li>
				);
			})}
		</ul>
	);
}
