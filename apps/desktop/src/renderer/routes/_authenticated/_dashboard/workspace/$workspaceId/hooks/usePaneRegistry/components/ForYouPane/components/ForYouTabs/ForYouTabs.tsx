import { Trans, useLingui } from "@lingui/react/macro";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@superset/ui/tabs";
import type { ReactNode } from "react";
import type { OverviewView } from "../../../../../../types";
import { TabCount } from "./components/TabCount";

interface ForYouTabsProps {
	view: OverviewView;
	onViewChange: (view: OverviewView) => void;
	planCount: number;
	sessionCount: number;
	plans: ReactNode;
	sessions: ReactNode;
	/** The project's check queue; without one the tab stays away. */
	checks?: { count: number | null; content: ReactNode };
	/** The reports sessions wrote; without one the tab stays away. */
	report?: { unread: boolean; content: ReactNode };
}

const LIST_CLASS =
	"h-auto w-fit max-w-full justify-start gap-1 overflow-x-auto rounded-[10px] bg-border/70 p-1";

const TRIGGER_CLASS =
	"h-[30px] flex-none gap-1.5 rounded-[7px] border-0 px-3 font-semibold text-muted-foreground hover:text-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm dark:data-[state=active]:bg-card";

const VIEWS: readonly OverviewView[] = [
	"plans",
	"sessions",
	"checks",
	"report",
];

export function isOverviewView(value: unknown): value is OverviewView {
	return VIEWS.includes(value as OverviewView);
}

/** Plans or sessions: two views of the same work; and the checks they wait on. */
export function ForYouTabs({
	view,
	onViewChange,
	planCount,
	sessionCount,
	plans,
	sessions,
	checks,
	report,
}: ForYouTabsProps) {
	const { t } = useLingui();
	const shown =
		(view === "checks" && !checks) || (view === "report" && !report)
			? "plans"
			: view;
	return (
		<Tabs
			value={shown}
			onValueChange={(value) => {
				if (isOverviewView(value)) onViewChange(value);
			}}
			className="gap-3"
		>
			<TabsList className={LIST_CLASS}>
				<TabsTrigger value="plans" className={TRIGGER_CLASS}>
					<Trans>Plans</Trans>
					<TabCount value={planCount} />
				</TabsTrigger>
				<TabsTrigger value="sessions" className={TRIGGER_CLASS}>
					<Trans>Sessions</Trans>
					<TabCount value={sessionCount} />
				</TabsTrigger>
				{checks && (
					<TabsTrigger value="checks" className={TRIGGER_CLASS}>
						<Trans context="the tab with the check queue">Checks</Trans>
						{checks.count !== null && <TabCount value={checks.count} />}
					</TabsTrigger>
				)}
				{report && (
					<TabsTrigger value="report" className={TRIGGER_CLASS}>
						<Trans context="the tab with the morning report">Report</Trans>
						{report.unread && (
							<span
								role="img"
								aria-label={t({ message: "new" })}
								className="size-1.5 rounded-full bg-amber-500"
							/>
						)}
					</TabsTrigger>
				)}
			</TabsList>
			<TabsContent value="plans">{plans}</TabsContent>
			<TabsContent value="sessions">{sessions}</TabsContent>
			{checks && <TabsContent value="checks">{checks.content}</TabsContent>}
			{report && <TabsContent value="report">{report.content}</TabsContent>}
		</Tabs>
	);
}
