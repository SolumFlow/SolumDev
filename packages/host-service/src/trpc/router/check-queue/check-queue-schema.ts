import { z } from "zod";

export const ENTRY_ID_PATTERN = /^[A-Za-z0-9._-]{1,100}:\d{1,10}(\.\d{1,16})?$/;
export const LOG_ID_PATTERN = /^[A-Za-z0-9._-]{1,100}:[A-Za-z0-9._-]{1,200}$/;

const text = (max: number) => z.string().max(max);
const isoTime = z.string().min(1).max(40);

const commandSchema = z.array(z.string().min(1).max(500)).min(1).max(20);

/** `<config dir>/check-queue.json`: the commands that read and change the project's check queue. */
export const checkQueueConfigSchema = z.strictObject({
	read: commandSchema,
	move: commandSchema.optional(),
	cancel: commandSchema.optional(),
	log: commandSchema.optional(),
});

export type CheckQueueConfig = z.infer<typeof checkQueueConfigSchema>;
export type CheckQueueCommandName = keyof CheckQueueConfig;

export const entrySchema = z.object({
	id: z.string().regex(ENTRY_ID_PATTERN),
	task: text(60),
	label: text(200),
	branch: text(300)
		.nullish()
		.transform((value) => value ?? null),
	commit: text(64)
		.nullish()
		.transform((value) => value ?? null),
	worktree: text(300)
		.nullish()
		.transform((value) => value ?? null),
	since: isoTime.nullish().transform((value) => value ?? null),
	movable: z.boolean().default(false),
	cancellable: z.boolean().default(false),
	estimate: z
		.object({ startsAt: isoTime, endsAt: isoTime })
		.nullish()
		.transform((value) => value ?? null),
});

const laneSchema = z.object({
	id: text(60),
	name: text(120),
	running: entrySchema.nullish().transform((value) => value ?? null),
	waiting: z.array(entrySchema).max(100),
});

const metricsSchema = z.object({
	cpuPercent: z.number().min(0).max(100),
	memoryPercent: z.number().min(0).max(100),
	diskFreeBytes: z.number().min(0),
	diskTotalBytes: z.number().min(0),
	loadPerCore: z
		.number()
		.min(0)
		.nullish()
		.transform((value) => value ?? null),
});

const recentSchema = z.object({
	task: text(60),
	label: text(200),
	branch: text(300)
		.nullish()
		.transform((value) => value ?? null),
	commit: text(64)
		.nullish()
		.transform((value) => value ?? null),
	outcome: z.enum(["passed", "failed", "cancelled", "unknown"]),
	startedAt: isoTime,
	minutes: z
		.number()
		.min(0)
		.nullish()
		.transform((value) => value ?? null),
	logId: z
		.string()
		.regex(LOG_ID_PATTERN)
		.nullish()
		.transform((value) => value ?? null),
});

const computerSchema = z.object({
	id: z.string().regex(/^[A-Za-z0-9._-]{1,100}$/),
	name: text(120),
	kind: z.enum(["linux", "macos"]),
	reachable: z.boolean(),
	error: text(300)
		.nullish()
		.transform((value) => value ?? null),
	measuredAt: isoTime,
	hours: z
		.object({
			from: text(5),
			until: text(5),
			timezone: text(60),
			openNow: z.boolean(),
		})
		.nullish()
		.transform((value) => value ?? null),
	can: z.array(text(60)).max(30).default([]),
	metrics: metricsSchema.nullish().transform((value) => value ?? null),
	lanes: z.array(laneSchema).max(20).default([]),
	recent: z.array(recentSchema).max(10).default([]),
});

/** What the project's read command prints, version 1. */
export const checkQueueSnapshotSchema = z.object({
	version: z.literal(1),
	measuredAt: isoTime,
	computers: z.array(computerSchema).max(20),
	dev: z
		.object({
			state: z.enum(["green", "red", "unknown"]),
			commit: text(64)
				.nullish()
				.transform((value) => value ?? null),
			since: isoTime.nullish().transform((value) => value ?? null),
		})
		.nullish()
		.transform((value) => value ?? null),
});

export type CheckQueueSnapshot = z.infer<typeof checkQueueSnapshotSchema>;
export type CheckQueueComputer = CheckQueueSnapshot["computers"][number];
export type CheckQueueEntry = z.infer<typeof entrySchema>;
