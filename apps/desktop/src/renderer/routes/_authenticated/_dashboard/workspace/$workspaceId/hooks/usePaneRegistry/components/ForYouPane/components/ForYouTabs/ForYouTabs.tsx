import { Trans, useLingui } from "@lingui/react/macro";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@superset/ui/tabs";
import type { ReactNode } from "react";
import type { OverviewView } from "../../../../../../types";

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
			<TabsList>
				<TabsTrigger value="plans" className="px-3">
					<Trans>Plans</Trans>
					<span className="text-xs tabular-nums text-muted-foreground">
						{planCount}
					</span>
				</TabsTrigger>
				<TabsTrigger value="sessions" className="px-3">
					<Trans>Sessions</Trans>
					<span className="text-xs tabular-nums text-muted-foreground">
						{sessionCount}
					</span>
				</TabsTrigger>
				{checks && (
					<TabsTrigger value="checks" className="px-3">
						<Trans context="the tab with the check queue">Checks</Trans>
						{checks.count !== null && (
							<span className="text-xs tabular-nums text-muted-foreground">
								{checks.count}
							</span>
						)}
					</TabsTrigger>
				)}
				{report && (
					<TabsTrigger value="report" className="px-3">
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
