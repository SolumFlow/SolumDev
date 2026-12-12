import type {
	CheckQueueLane,
	CheckQueueSnapshot,
	PendingChange,
} from "../../../../hooks/useCheckQueue/types";

function moveInLane(
	lane: CheckQueueLane,
	change: Extract<PendingChange, { kind: "move" }>,
): CheckQueueLane {
	const moving = lane.waiting.find((entry) => entry.id === change.entryId);
	if (!moving) return lane;
	const rest = lane.waiting.filter((entry) => entry.id !== change.entryId);
	const at =
		"toFront" in change
			? 0
			: rest.findIndex((entry) => entry.id === change.before);
	if (at < 0) return lane;
	return {
		...lane,
		waiting: [...rest.slice(0, at), moving, ...rest.slice(at)],
	};
}

/** The queue as it will look once the pending change is done. */
export function applyPendingChange(
	snapshot: CheckQueueSnapshot,
	change: PendingChange | null,
): CheckQueueSnapshot {
	if (!change || change.kind === "cancel") return snapshot;
	return {
		...snapshot,
		computers: snapshot.computers.map((computer) => ({
			...computer,
			lanes: computer.lanes.map((lane) => moveInLane(lane, change)),
		})),
	};
}

/** The entry ids that the pending change touches, shown faded until it is done. */
export function pendingEntryIds(change: PendingChange | null): Set<string> {
	if (!change) return new Set();
	if (change.kind === "move" && "before" in change) {
		return new Set([change.entryId, change.before]);
	}
	return new Set([change.entryId]);
}
