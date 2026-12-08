import type { TabColor } from "@superset/shared/tab-colors";

export type { TabColor };

export type SplitDirection = "horizontal" | "vertical";

export type SplitPosition = "top" | "right" | "bottom" | "left";

export type SplitBranch = "first" | "second";

export type SplitPath = SplitBranch[];

export type LayoutNode =
	| { type: "pane"; paneId: string }
	| {
			type: "split";
			direction: SplitDirection;
			first: LayoutNode;
			second: LayoutNode;
			splitPercentage?: number;
	  };

export interface Pane<TData> {
	id: string;
	kind: string;
	/** A name the user gave the pane. */
	titleOverride?: string;
	/** A starting name such as the agent's; any live title replaces it. */
	defaultTitle?: string;
	pinned?: boolean;
	data: TData;
}

/** What an agent set on its own tab. The user's own values win over it. */
export interface TabAgentLabel {
	title?: string;
	color?: TabColor;
	emoji?: string;
}

export interface Tab<TData> {
	id: string;
	titleOverride?: string;
	color?: TabColor;
	emoji?: string;
	agentLabel?: TabAgentLabel;
	createdAt: number;
	activePaneId: string | null;
	layout: LayoutNode;
	panes: Record<string, Pane<TData>>;
}

export interface WorkspaceState<TData> {
	version: 1;
	tabs: Tab<TData>[];
	activeTabId: string | null;
}
