import { useEffect, useRef } from "react";
import type { ConsumeSearch, PaneTarget } from "../../types";
import { showOverviewTab } from "../../utils/showOverviewTab";
import { focusQuestionCard } from "../usePaneRegistry/components/QuestionCard";

const CARD_FOCUS_ATTEMPTS = 20;
const CARD_FOCUS_RETRY_MS = 250;

interface UseConsumeOpenSessionsRequestArgs {
	viewer: PaneTarget;
	workspaceId: string;
	requestId: string | undefined;
	consumeSearch: ConsumeSearch;
}

/**
 * Opens the For you tab on its sessions (or shows the one already open) when a question
 * notification or the questions bell links here, then focuses this
 * session's question card once it has loaded.
 */
export function useConsumeOpenSessionsRequest({
	viewer,
	workspaceId,
	requestId,
	consumeSearch,
}: UseConsumeOpenSessionsRequestArgs): void {
	const consumedRef = useRef<Set<string>>(new Set());
	const focusTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
		undefined,
	);

	useEffect(() => () => clearTimeout(focusTimerRef.current), []);

	useEffect(() => {
		if (!requestId || consumedRef.current.has(requestId)) return;
		consumedRef.current.add(requestId);
		viewer.reveal();
		showOverviewTab(viewer.store, ({ plan: _plan, ...rest }) => ({
			...rest,
			view: "sessions",
		}));
		consumeSearch(["openSessionsRequestId"]);

		// Clearing the search param re-runs this effect, so the retry timer must outlive it.
		let attempts = 0;
		const tryFocus = () => {
			attempts++;
			if (focusQuestionCard(workspaceId) || attempts >= CARD_FOCUS_ATTEMPTS)
				return;
			focusTimerRef.current = setTimeout(tryFocus, CARD_FOCUS_RETRY_MS);
		};
		clearTimeout(focusTimerRef.current);
		focusTimerRef.current = setTimeout(tryFocus, 0);
	}, [viewer, workspaceId, requestId, consumeSearch]);
}
