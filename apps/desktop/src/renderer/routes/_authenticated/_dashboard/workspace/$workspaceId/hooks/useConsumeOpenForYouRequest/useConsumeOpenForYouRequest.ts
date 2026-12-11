import { useEffect, useRef } from "react";
import type { ConsumeSearch, ForYouPaneData, PaneTarget } from "../../types";

interface UseConsumeOpenForYouRequestArgs {
	viewer: PaneTarget;
	requestId: string | undefined;
	/** The plan folder to open, if any. */
	plan: string | undefined;
	consumeSearch: ConsumeSearch;
}

/**
 * Opens the For you tab (or shows the one already open) when an action
 * notification or the bell links here, on the plan it names.
 */
export function useConsumeOpenForYouRequest({
	viewer,
	requestId,
	plan,
	consumeSearch,
}: UseConsumeOpenForYouRequestArgs): void {
	const consumedRef = useRef<Set<string>>(new Set());

	useEffect(() => {
		if (!requestId || consumedRef.current.has(requestId)) return;
		consumedRef.current.add(requestId);
		viewer.reveal();
		const state = viewer.store.getState();
		const data: ForYouPaneData = { kind: "for-you", ...(plan ? { plan } : {}) };
		const existing = state.tabs.find((tab) =>
			Object.values(tab.panes).some((pane) => pane.kind === "for-you"),
		);
		if (existing) {
			state.setActiveTab(existing.id);
			const pane = Object.values(existing.panes).find(
				(candidate) => candidate.kind === "for-you",
			);
			if (pane && plan) state.setPaneData({ paneId: pane.id, data });
		} else {
			state.addTab({ panes: [{ kind: "for-you", data }] });
		}
		consumeSearch(["openForYouRequestId", "forYouPlan"]);
	}, [viewer, requestId, plan, consumeSearch]);
}
