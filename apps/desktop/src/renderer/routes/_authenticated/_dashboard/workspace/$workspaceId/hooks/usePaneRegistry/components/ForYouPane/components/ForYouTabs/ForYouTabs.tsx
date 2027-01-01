import { Trans, useLingui } from "@lingui/react/macro";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@superset/ui/tabs";
import type { ReactNode } from "react";
import type { OverviewView } from "../../../../../../types";
import { TabCount } from "./components/TabCount";
import { TroubleMark } from "./components/TroubleMark";

interface ForYouTabsProps {
	view: OverviewView;
	onViewChange: (view: OverviewView) => void;
	mockUps: { count: number; content: ReactNode };
	actions: { count: number; content: ReactNode };
	/** What runs now and what comes next; the mark says the planner cannot be relied on. */
	planner: { trouble: boolean; content: ReactNode };
	planCount: number;
	sessionCount: number;
	plans: ReactNode;
	sessions: ReactNode;
	/** Checks and open PRs; the count is absent while there is no queue to count. The mark says a test computer needs the user. */
	checks: { count: number | null; trouble: boolean; content: ReactNode };
	/** The reports sessions wrote; without one the tab stays away. */
	report?: { unread: boolean; content: ReactNode };
}

const LIST_CLASS =
	"h-auto w-fit max-w-full justify-start gap-1 overflow-x-auto rounded-[10px] bg-border/70 p-1";

const TRIGGER_CLASS =
	"h-[30px] flex-none gap-1.5 rounded-[7px] border-0 px-3 font-semibold text-muted-foreground hover:text-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm dark:data-[state=active]:bg-card";

const VIEWS: readonly OverviewView[] = [
	"mockups",
	"actions",
	"planner",
	"plans",
	"sessions",
	"checks",
	"report",
];

export function isOverviewView(value: unknown): value is OverviewView {
	return VIEWS.includes(value as OverviewView);
}

/** What waits on the user in two lists, then what runs and comes next, plans or sessions as two views of the same work, and the checks they wait on. */
export function ForYouTabs({
	view,
	onViewChange,
	mockUps,
	actions,
	planner,
	planCount,
	sessionCount,
	plans,
	sessions,
	checks,
	report,
}: ForYouTabsProps) {
	const { t } = useLingui();
	const shown = view === "report" && !report ? "planner" : view;
	return (
		<Tabs
			value={shown}
			onValueChange={(value) => {
				if (isOverviewView(value)) onViewChange(value);
			}}
			className="gap-3"
		>
			<TabsList className={LIST_CLASS}>
				<TabsTrigger value="mockups" className={TRIGGER_CLASS}>
					<Trans>Mock-ups</Trans>
					<TabCount value={mockUps.count} waiting />
				</TabsTrigger>
				<TabsTrigger value="actions" className={TRIGGER_CLASS}>
					<Trans context="the tab with what only the user can do">
						Actions
					</Trans>
					<TabCount value={actions.count} waiting />
				</TabsTrigger>
				<TabsTrigger value="planner" className={TRIGGER_CLASS}>
					<Trans context="the tab with what runs now and what comes next">
						Planner
					</Trans>
					{planner.trouble && (
						<TroubleMark
							label={t({ message: "something is wrong with the planner" })}
						/>
					)}
				</TabsTrigger>
				<TabsTrigger value="plans" className={TRIGGER_CLASS}>
					<Trans>Plans</Trans>
					<TabCount value={planCount} />
				</TabsTrigger>
				<TabsTrigger value="sessions" className={TRIGGER_CLASS}>
					<Trans>Sessions</Trans>
					<TabCount value={sessionCount} />
				</TabsTrigger>
				<TabsTrigger value="checks" className={TRIGGER_CLASS}>
					<Trans context="the tab with the check queue">Checks</Trans>
					{checks.count !== null && <TabCount value={checks.count} />}
					{checks.trouble && (
						<TroubleMark
							label={t({ message: "a test computer needs attention" })}
						/>
					)}
				</TabsTrigger>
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
			<TabsContent value="mockups">{mockUps.content}</TabsContent>
			<TabsContent value="actions">{actions.content}</TabsContent>
			<TabsContent value="planner">{planner.content}</TabsContent>
			<TabsContent value="plans">{plans}</TabsContent>
			<TabsContent value="sessions">{sessions}</TabsContent>
			<TabsContent value="checks">{checks.content}</TabsContent>
			{report && <TabsContent value="report">{report.content}</TabsContent>}
		</Tabs>
	);
}
