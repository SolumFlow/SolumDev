import { useEffect, useRef } from "react";
import { useForYouFocusStore } from "../../../../stores/forYouFocusStore";
import type { ConsumeSearch, PaneTarget } from "../../types";
import { showOverviewTab } from "../../utils/showOverviewTab";

interface UseConsumeOpenSessionsRequestArgs {
	viewer: PaneTarget;
	workspaceId: string;
	requestId: string | undefined;
	consumeSearch: ConsumeSearch;
}

/**
 * Opens the For you tab (or shows the one already open) on what this session
 * asks, when a question notification links here.
 */
export function useConsumeOpenSessionsRequest({
	viewer,
	workspaceId,
	requestId,
	consumeSearch,
}: UseConsumeOpenSessionsRequestArgs): void {
	const consumedRef = useRef<Set<string>>(new Set());

	useEffect(() => {
		if (!requestId || consumedRef.current.has(requestId)) return;
		consumedRef.current.add(requestId);
		viewer.reveal();
		useForYouFocusStore.getState().focus({ kind: "session", workspaceId });
		showOverviewTab(viewer.store, ({ plan: _plan, ...rest }) => ({
			...rest,
			view: "mockups",
		}));
		consumeSearch(["openSessionsRequestId"]);
	}, [viewer, workspaceId, requestId, consumeSearch]);
}
