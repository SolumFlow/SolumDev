import { useEffect, useRef, useState } from "react";
import {
	type ChangeSnapshot,
	keepRecent,
	type RecentChange,
	recentChanges,
} from "../../utils/recentChanges";

/**
 * Lines for what changed since the tab opened; kept in memory only. Until
 * every source has answered (`ready`), nothing counts as a change.
 */
export function useRecentChanges(
	snapshot: ChangeSnapshot,
	ready: boolean,
): RecentChange[] {
	const previous = useRef<ChangeSnapshot | null>(null);
	const [changes, setChanges] = useState<RecentChange[]>([]);
	useEffect(() => {
		if (!ready) return;
		const added = recentChanges(previous.current, snapshot, Date.now());
		previous.current = snapshot;
		if (added.length > 0) setChanges((current) => keepRecent(current, added));
	}, [snapshot, ready]);
	return changes;
}
