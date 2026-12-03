import type { WorkspaceStore } from "@superset/panes";
import { useEffect } from "react";
import type { StoreApi } from "zustand/vanilla";
import type { PaneViewerData } from "../../types";

type PaneStore = StoreApi<WorkspaceStore<PaneViewerData>>;

/** Takes every chat pane out of the layout. The chat session itself keeps running. */
export function removeChatPanes(store: PaneStore): void {
	const chatPanes = store.getState().tabs.flatMap((tab) =>
		Object.values(tab.panes)
			.filter((pane) => pane.kind === "chat-v3")
			.map((pane) => ({ tabId: tab.id, paneId: pane.id })),
	);
	for (const { tabId, paneId } of chatPanes) {
		store.getState().closePane({ tabId, paneId, intent: "remove" });
	}
}

/** Keeps chat panes out of the layout while the user has the chat interface turned off. */
export function useRemoveChatPanes(store: PaneStore, chatOff: boolean): void {
	useEffect(() => {
		if (!chatOff) return;
		removeChatPanes(store);
		return store.subscribe(() => removeChatPanes(store));
	}, [store, chatOff]);
}
