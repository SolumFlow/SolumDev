import type { AppRouter } from "@superset/host-service";
import type { inferRouterOutputs } from "@trpc/server";

type RouterOutputs = inferRouterOutputs<AppRouter>;

export type CheckQueueStatus = RouterOutputs["checkQueue"]["status"];
export type CheckQueueReading = RouterOutputs["checkQueue"]["read"];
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
