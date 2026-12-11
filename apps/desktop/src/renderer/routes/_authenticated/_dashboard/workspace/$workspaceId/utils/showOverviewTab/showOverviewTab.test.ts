import { describe, expect, test } from "bun:test";
import { createWorkspaceStore } from "@superset/panes";
import type { PaneViewerData } from "../../types";
import { getPaneKey } from "../getPaneKey";
import { showOverviewTab } from "./showOverviewTab";

function store() {
	return createWorkspaceStore<PaneViewerData>({ getPaneKey });
}

function overviewPanes(target: ReturnType<typeof store>) {
	return target
		.getState()
		.tabs.flatMap((tab) => Object.values(tab.panes))
		.filter((pane) => pane.kind === "for-you" || pane.kind === "sessions");
}

describe("showOverviewTab", () => {
	test("opens one For you tab when there is none", () => {
		const target = store();
		showOverviewTab(target);
		showOverviewTab(target);
		expect(overviewPanes(target).map((pane) => pane.data)).toEqual([
			{ kind: "for-you" },
		]);
	});

	test("an older Sessions tab is the For you tab, and keeps its kind", () => {
		const target = store();
		target.getState().addTab({
			id: "old",
			panes: [{ id: "old-pane", kind: "sessions", data: { kind: "sessions" } }],
		});
		target.getState().addTab({
			id: "other",
			panes: [{ id: "files", kind: "files", data: { kind: "files" } }],
		});

		showOverviewTab(target, (state) => ({
			...state,
			view: "plans",
			plan: "261211-a",
		}));

		expect(target.getState().activeTabId).toBe("old");
		expect(overviewPanes(target).map((pane) => pane.data)).toEqual([
			{ kind: "sessions", view: "plans", plan: "261211-a" },
		]);
	});
});
