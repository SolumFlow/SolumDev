import { useEffect, useRef } from "react";
import { useForYouFocusStore } from "../../../../stores/forYouFocusStore";
import type { ForYouLinkTab } from "../../../../utils/workspace-navigation";
import type { ConsumeSearch, PaneTarget } from "../../types";
import { showOverviewTab } from "../../utils/showOverviewTab";

interface UseConsumeOpenForYouRequestArgs {
	viewer: PaneTarget;
	/** False until the saved layout of the workspace is there; it replaces a tab opened before. */
	isLayoutReady: boolean;
	requestId: string | undefined;
	/** The plan folder to open, if any. */
	plan: string | undefined;
	/** The tab to open instead of a plan. */
	tab?: ForYouLinkTab;
	/** The mock-up or action to open in that tab. */
	item?: string;
	consumeSearch: ConsumeSearch;
}

/**
 * Opens the For you tab (or shows the one already open) when an action
 * notification or the bell links here, on the plan or the tab it names.
 */
export function useConsumeOpenForYouRequest({
	viewer,
	isLayoutReady,
	requestId,
	plan,
	tab,
	item,
	consumeSearch,
}: UseConsumeOpenForYouRequestArgs): void {
	const consumedRef = useRef<Set<string>>(new Set());

	useEffect(() => {
		if (!isLayoutReady || !requestId || consumedRef.current.has(requestId))
			return;
		consumedRef.current.add(requestId);
		viewer.reveal();
		if (item) useForYouFocusStore.getState().focus({ kind: "item", id: item });
		showOverviewTab(
			viewer.store,
			tab
				? ({ plan: _closed, ...state }) => ({ ...state, view: tab })
				: plan
					? (state) => ({ ...state, view: "plans", plan })
					: undefined,
		);
		consumeSearch([
			"openForYouRequestId",
			"forYouPlan",
			"forYouTab",
			"forYouItem",
		]);
	}, [viewer, isLayoutReady, requestId, plan, tab, item, consumeSearch]);
}
