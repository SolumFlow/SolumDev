import { useEffect, useRef } from "react";
import type { ForYouLinkTab } from "../../../../utils/workspace-navigation";
import type { ConsumeSearch, PaneTarget } from "../../types";
import { showOverviewTab } from "../../utils/showOverviewTab";

interface UseConsumeOpenForYouRequestArgs {
	viewer: PaneTarget;
	requestId: string | undefined;
	/** The plan folder to open, if any. */
	plan: string | undefined;
	/** The tab to open instead of a plan. */
	tab?: ForYouLinkTab;
	consumeSearch: ConsumeSearch;
}

/**
 * Opens the For you tab (or shows the one already open) when an action
 * notification or the bell links here, on the plan or the tab it names.
 */
export function useConsumeOpenForYouRequest({
	viewer,
	requestId,
	plan,
	tab,
	consumeSearch,
}: UseConsumeOpenForYouRequestArgs): void {
	const consumedRef = useRef<Set<string>>(new Set());

	useEffect(() => {
		if (!requestId || consumedRef.current.has(requestId)) return;
		consumedRef.current.add(requestId);
		viewer.reveal();
		showOverviewTab(
			viewer.store,
			tab
				? ({ plan: _closed, ...state }) => ({ ...state, view: tab })
				: plan
					? (state) => ({ ...state, view: "plans", plan })
					: undefined,
		);
		consumeSearch(["openForYouRequestId", "forYouPlan", "forYouTab"]);
	}, [viewer, requestId, plan, tab, consumeSearch]);
}
