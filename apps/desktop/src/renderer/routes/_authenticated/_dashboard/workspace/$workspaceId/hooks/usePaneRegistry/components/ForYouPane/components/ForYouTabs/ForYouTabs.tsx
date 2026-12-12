import { Trans } from "@lingui/react/macro";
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
}

const VIEWS: readonly OverviewView[] = ["plans", "sessions", "checks"];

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
}: ForYouTabsProps) {
	const shown = view === "checks" && !checks ? "plans" : view;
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
			</TabsList>
			<TabsContent value="plans">{plans}</TabsContent>
			<TabsContent value="sessions">{sessions}</TabsContent>
			{checks && <TabsContent value="checks">{checks.content}</TabsContent>}
		</Tabs>
	);
}
