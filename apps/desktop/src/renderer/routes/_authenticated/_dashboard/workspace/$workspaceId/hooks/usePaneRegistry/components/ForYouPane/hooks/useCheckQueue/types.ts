import type { AppRouter } from "@superset/host-service";
import type { inferRouterOutputs } from "@trpc/server";

type RouterOutputs = inferRouterOutputs<AppRouter>;

type HostStatus = RouterOutputs["checkQueue"]["status"];
type HostReading = RouterOutputs["checkQueue"]["read"];

/** An older host sends no `canRetest`, and no `retests` in a read. */
export type CheckQueueStatus = HostStatus extends infer Each
	? Each extends HostStatus
		? Omit<Each, "canRetest"> & { canRetest?: boolean }
		: never
	: never;
/** Why there is no queue to show when the host gave no status of its own. */
export type CheckQueueAbsence =
	| { state: "old-host" }
	| { state: "unreadable"; message: string | null };
export type CheckQueueView = CheckQueueStatus | CheckQueueAbsence;
export type CheckQueueReading = Omit<HostReading, "retests"> & {
	retests?: HostReading["retests"];
};
export type CheckRetest = HostReading["retests"][number];
export type CheckQueueWarning =
	RouterOutputs["checkQueue"]["warnings"]["warnings"][number];
export type CheckQueueSnapshot = NonNullable<CheckQueueReading["snapshot"]>;
export type CheckQueueComputer = CheckQueueSnapshot["computers"][number];
export type CheckQueueLane = CheckQueueComputer["lanes"][number];
export type CheckQueueEntry = CheckQueueLane["waiting"][number];
export type CheckQueueRecent = CheckQueueComputer["recent"][number];
export type CheckQueueLink = CheckQueueReading["links"][string];
export type CheckQueueMetricPoint =
	CheckQueueReading["history"][string][number];

/** A change the user asked for that the queue has not confirmed yet. */
export type PendingChange =
	| { kind: "move"; entryId: string; before: string }
	| { kind: "move"; entryId: string; toFront: true }
	| { kind: "cancel"; entryId: string };
