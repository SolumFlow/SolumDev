import { describe, expect, it } from "bun:test";
import { createWorkspaceStore } from "@superset/panes";
import type { ChatPaneData, PaneViewerData } from "../../types";
import { removeChatPanes } from "./useRemoveChatPanes";

const chatPane = (terminalId: string) => ({
	kind: "chat-v3" as const,
	data: {
		terminalId,
		sessionId: `session-${terminalId}`,
		agent: { id: "claude" },
	} satisfies ChatPaneData,
});
const terminalPane = (terminalId: string) => ({
	kind: "terminal" as const,
	data: { terminalId },
});

describe("removeChatPanes", () => {
	it("removes chat tabs and keeps terminal tabs", () => {
		const store = createWorkspaceStore<PaneViewerData>();
		store.getState().addTab({ panes: [terminalPane("t-1")] });
		store.getState().addTab({ panes: [chatPane("c-1")] });

		removeChatPanes(store);

		const kinds = store
			.getState()
			.tabs.flatMap((tab) => Object.values(tab.panes).map((p) => p.kind));
		expect(kinds).toEqual(["terminal"]);
	});

	it("keeps the terminal of a tab that also held a chat", () => {
		const store = createWorkspaceStore<PaneViewerData>();
		store.getState().addTab({ panes: [terminalPane("t-1")] });
		const tabId = store.getState().activeTabId;
		if (!tabId) throw new Error("Expected a tab");
		store.getState().addPane({ tabId, pane: chatPane("c-1") });

		removeChatPanes(store);

		const tab = store.getState().tabs[0];
		expect(store.getState().tabs).toHaveLength(1);
		expect(Object.values(tab?.panes ?? {}).map((p) => p.kind)).toEqual([
			"terminal",
		]);
	});

	it("does not report the chat as closed, so its session is not stopped", () => {
		const store = createWorkspaceStore<PaneViewerData>();
		store.getState().addTab({ panes: [chatPane("c-1")] });
		const closed: string[] = [];
		store
			.getState()
			.subscribePaneClose((panes) => closed.push(...panes.map((p) => p.kind)));

		removeChatPanes(store);

		expect(store.getState().tabs).toHaveLength(0);
		expect(closed).toEqual([]);
	});
});
