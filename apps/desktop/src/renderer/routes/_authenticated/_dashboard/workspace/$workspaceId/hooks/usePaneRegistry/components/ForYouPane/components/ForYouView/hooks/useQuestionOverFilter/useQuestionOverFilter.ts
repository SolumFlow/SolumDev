import { useEffect, useRef } from "react";
import {
	QUESTION_CARD_FOCUS_EVENT,
	questionCardId,
} from "../../../../../QuestionCard";

/** A request to show the questions of a session puts the filter back first. */
export function useQuestionOverFilter(
	filtered: boolean,
	onShowWaiting: () => void,
): void {
	const asked = useRef<string | null>(null);
	useEffect(() => {
		if (!filtered) return;
		const onRequest = (event: Event) => {
			asked.current = (event as CustomEvent<string>).detail;
			onShowWaiting();
		};
		window.addEventListener(QUESTION_CARD_FOCUS_EVENT, onRequest);
		return () =>
			window.removeEventListener(QUESTION_CARD_FOCUS_EVENT, onRequest);
	}, [filtered, onShowWaiting]);
	useEffect(() => {
		if (filtered || !asked.current) return;
		const card = document.getElementById(questionCardId(asked.current));
		asked.current = null;
		card?.scrollIntoView({ block: "nearest" });
		card?.focus({ preventScroll: true });
	}, [filtered]);
}
