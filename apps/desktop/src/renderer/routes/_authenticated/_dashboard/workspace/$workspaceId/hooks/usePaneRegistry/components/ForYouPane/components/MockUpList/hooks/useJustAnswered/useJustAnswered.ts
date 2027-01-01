import { useEffect, useRef, useState } from "react";
import type { JustAnsweredSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";

const SHOWN_MS = 4_000;

/** Mock-ups that were in this list and were then answered in the session, for as long as their row says so. */
export function useJustAnswered(
	openIds: ReadonlyArray<string>,
	justAnswered: ReadonlyArray<JustAnsweredSet>,
	shownMs = SHOWN_MS,
): JustAnsweredSet[] {
	const wasOpen = useRef(new Set<string>());
	const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
	const [shown, setShown] = useState<JustAnsweredSet[]>([]);
	useEffect(() => {
		const fresh = justAnswered.filter((set) => wasOpen.current.delete(set.id));
		for (const id of openIds) wasOpen.current.add(id);
		if (fresh.length === 0) return;
		setShown((current) => [...current, ...fresh]);
		const timer = setTimeout(() => {
			timers.current.delete(timer);
			setShown((current) => current.filter((set) => !fresh.includes(set)));
		}, shownMs);
		timers.current.add(timer);
	}, [openIds, justAnswered, shownMs]);
	useEffect(() => {
		const running = timers.current;
		return () => {
			for (const timer of running) clearTimeout(timer);
		};
	}, []);
	return shown;
}
