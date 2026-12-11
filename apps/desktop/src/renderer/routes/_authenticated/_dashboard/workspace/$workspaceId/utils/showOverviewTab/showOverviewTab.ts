import type {
	ForYouPaneData,
	OverviewPaneState,
	PaneTarget,
	PaneViewerData,
	SessionsPaneData,
} from "../../types";

type OverviewPaneData = ForYouPaneData | SessionsPaneData;

function isOverviewKind(kind: string): kind is OverviewPaneData["kind"] {
	return kind === "for-you" || kind === "sessions";
}

/**
 * Shows the For you tab, or opens one. An older Sessions tab counts as one,
 * so a project never gets a second. `change` sets the view or plan.
 */
export function showOverviewTab(
	store: PaneTarget["store"],
	change?: (state: OverviewPaneState) => OverviewPaneState,
): void {
	const state = store.getState();
	for (const tab of state.tabs) {
		const pane = Object.values(tab.panes).find((candidate) =>
			isOverviewKind(candidate.kind),
		);
		if (!pane || !isOverviewKind(pane.kind)) continue;
		state.setActiveTab(tab.id);
		if (change) {
			const data = pane.data as OverviewPaneData;
			const next: PaneViewerData = { ...change(data), kind: data.kind };
			state.setPaneData({ paneId: pane.id, data: next });
		}
		return;
	}
	const data: ForYouPaneData = { ...change?.({}), kind: "for-you" };
	state.addTab({ panes: [{ kind: "for-you", data }] });
}
