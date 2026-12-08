import type { Pane, Tab, WorkspaceState } from "@superset/panes";
import { AGENT_IDENTITY_LABELS } from "@superset/shared/agent-catalog";

const AGENT_NAMES: ReadonlySet<string> = new Set(
	Object.values(AGENT_IDENTITY_LABELS),
);

/** Kinds an agent was launched into; a file pane never carried an agent's name. */
const AGENT_PANE_KINDS: ReadonlySet<string> = new Set(["terminal", "chat-v3"]);

function isAgentName(title: string | undefined): title is string {
	return title !== undefined && AGENT_NAMES.has(title);
}

function withDefaultTitle(pane: Pane<unknown>, title: string): Pane<unknown> {
	return pane.defaultTitle ? pane : { ...pane, defaultTitle: title };
}

function movePaneName(pane: Pane<unknown>): Pane<unknown> {
	if (!isAgentName(pane.titleOverride)) return pane;
	const { titleOverride, ...rest } = pane;
	return withDefaultTitle(rest, titleOverride);
}

function moveTabNames(tab: Tab<unknown>): Tab<unknown> {
	const panes: Record<string, Pane<unknown>> = {};
	for (const [id, pane] of Object.entries(tab.panes)) {
		panes[id] = movePaneName(pane);
	}
	if (!isAgentName(tab.titleOverride)) return { ...tab, panes };

	const titlePaneId = agentPaneId(tab, panes);
	if (!titlePaneId) return { ...tab, panes };
	const { titleOverride, ...rest } = tab;
	panes[titlePaneId] = withDefaultTitle(panes[titlePaneId], titleOverride);
	return { ...rest, panes };
}

/** The active pane when an agent runs in it, else the first pane that runs one. */
function agentPaneId(
	tab: Tab<unknown>,
	panes: Record<string, Pane<unknown>>,
): string | undefined {
	const isAgentPane = (id: string | null | undefined): id is string =>
		!!id && !!panes[id] && AGENT_PANE_KINDS.has(panes[id].kind);
	if (isAgentPane(tab.activePaneId)) return tab.activePaneId;
	return Object.keys(panes).find(isAgentPane);
}

/**
 * Launchers used to store the agent's name ("Claude") as a fixed tab name,
 * which hid the title the agent sets. Such a name becomes the pane's
 * starting name. Runs once per stored workspace: afterwards an exact agent
 * name is one the user chose.
 */
export function agentNamesToDefaultTitles(
	layout: WorkspaceState<unknown>,
): WorkspaceState<unknown> {
	return { ...layout, tabs: layout.tabs.map(moveTabNames) };
}
