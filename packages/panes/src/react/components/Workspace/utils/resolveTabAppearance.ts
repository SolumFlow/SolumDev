import type { Tab, TabColor } from "../../../../types";

export interface TabAppearance {
	color?: TabColor;
	emoji?: string;
}

/** The user's color and emoji win; the agent's fill what the user left empty. */
export function resolveTabAppearance<TData>(tab: Tab<TData>): TabAppearance {
	return {
		color: tab.color ?? tab.agentLabel?.color,
		emoji: tab.emoji ?? tab.agentLabel?.emoji,
	};
}
