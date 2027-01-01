import { useState } from "react";
import type { OverviewView } from "../../../../../../types";

interface StartViewInput {
	/** Mock-ups and actions were read once. */
	ready: boolean;
	mockUps: number;
	actions: number;
	fallback: OverviewView;
}

/**
 * The tab to start on while the user chose none: the first one where
 * something waits. It is settled once, so an answer does not move the user.
 */
export function useStartView({
	ready,
	mockUps,
	actions,
	fallback,
}: StartViewInput): OverviewView {
	const [settled, setSettled] = useState<OverviewView | null>(null);
	if (settled) return settled;
	if (!ready) return fallback;
	const view = mockUps > 0 ? "mockups" : actions > 0 ? "actions" : fallback;
	setSettled(view);
	return view;
}
