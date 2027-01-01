import { create } from "zustand";

/** The row to open in the For you tab: one thing, or what a session asks. */
export type ForYouFocusTarget =
	| { kind: "item"; id: string }
	| { kind: "session"; workspaceId: string };

interface ForYouFocusState {
	request: { target: ForYouFocusTarget; at: number } | null;
	focus: (target: ForYouFocusTarget) => void;
	clear: () => void;
}

/** Module scope, because the link is clicked before the tab it opens is there. */
export const useForYouFocusStore = create<ForYouFocusState>()((set) => ({
	request: null,
	focus: (target) => set({ request: { target, at: Date.now() } }),
	clear: () => set({ request: null }),
}));
