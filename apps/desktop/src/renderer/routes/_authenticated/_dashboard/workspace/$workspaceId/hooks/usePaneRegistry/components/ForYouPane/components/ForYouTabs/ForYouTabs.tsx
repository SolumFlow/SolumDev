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
}

function isView(value: string): value is OverviewView {
	return value === "plans" || value === "sessions";
}

/** Plans or sessions: two views of the same work. */
export function ForYouTabs({
	view,
	onViewChange,
	planCount,
	sessionCount,
	plans,
	sessions,
}: ForYouTabsProps) {
	return (
		<Tabs
			value={view}
			onValueChange={(value) => {
				if (isView(value)) onViewChange(value);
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
			</TabsList>
			<TabsContent value="plans">{plans}</TabsContent>
			<TabsContent value="sessions">{sessions}</TabsContent>
		</Tabs>
	);
}
