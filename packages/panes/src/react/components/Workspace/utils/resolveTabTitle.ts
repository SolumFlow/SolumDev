import type { Pane, Tab } from "../../../../types";
import type { PaneRegistry } from "../../../types";

/**
 * The pane that drives the tab title: the only pane (single-pane tab) or
 * the active pane (multi-pane tab). Undefined for empty tabs or stale
 * activePaneId references.
 */
export function pickTabTitlePane<TData>(
	tab: Tab<TData>,
): Pane<TData> | undefined {
	const panes = Object.values(tab.panes);
	if (panes.length === 1) return panes[0];
	if (panes.length > 1 && tab.activePaneId) return tab.panes[tab.activePaneId];
	return undefined;
}

/**
 * Precedence, the user's choices first:
 *
 *   tab.titleOverride            (user)
 *   tab.agentLabel.title         (agent command)
 *   pane.titleOverride           (user, only/active pane)
 *   liveTitle                    (e.g. the terminal's own title)
 *   pane.defaultTitle            (starting name such as "Claude")
 *   registry.getTitle(pane)
 *   "Tab N"
 */
export function resolveTabTitle<TData>(
	tab: Tab<TData>,
	tabs: Tab<TData>[],
	registry: PaneRegistry<TData>,
	untitled: (number: number) => string,
	liveTitle?: string,
): string {
	if (tab.titleOverride) return tab.titleOverride;
	if (tab.agentLabel?.title) return tab.agentLabel.title;
	const pane = pickTabTitlePane(tab);
	if (pane?.titleOverride) return pane.titleOverride;
	if (liveTitle) return liveTitle;
	if (pane?.defaultTitle) return pane.defaultTitle;
	const staticTitle = pane ? registry[pane.kind]?.getTitle?.(pane) : undefined;
	if (staticTitle) return staticTitle;
	return untitled(tabs.indexOf(tab) + 1);
}
