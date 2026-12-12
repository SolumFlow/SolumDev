/**
 * Shared notification types used by both main and renderer processes.
 * Kept in shared/ to avoid cross-boundary imports.
 */

export type NotificationSource =
	| { type: "terminal"; id: string }
	| { type: "chat"; id: string };

export interface NotificationSourceFocusTarget {
	workspaceId: string;
	source: NotificationSource;
	/** Open this view of the workspace instead of focusing the source. */
	view?: "sessions" | "for-you";
	/** With view "for-you": the plan folder to open. */
	plan?: string;
	/** With view "for-you": the tab to open instead of a plan. */
	tab?: "report";
}
