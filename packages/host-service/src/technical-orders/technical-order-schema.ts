import { z } from "zod";
import { relativePathSchema } from "../planner/contract/planning-snapshot-schema";
import { safeIdSchema, text } from "../proposals/proposal-schema";

/** Text a colleague released. What the customer wrote is never in it. */
export const technicalOrderSchema = z
	.object({
		orderId: safeIdSchema,
		orderVersion: z.number().int().min(1),
		accountId: safeIdSchema,
		projectId: safeIdSchema,
		taskId: safeIdSchema,
		workKey: text(200),
		goal: text(2000),
		repositoryId: safeIdSchema,
		allowedPaths: z.array(relativePathSchema).max(200),
		acceptance: z.array(text(500)).max(20),
		releasedBy: text(200).nullish(),
		releasedAt: z.string().datetime({ offset: true }).nullish(),
	})
	.strict();

export type TechnicalOrder = z.infer<typeof technicalOrderSchema>;

/** What already exists for this task; used again, never replaced or cleaned up. */
export const existingWorkSchema = z.object({
	branch: z.string().max(300).nullable(),
	pullRequest: z.number().int().min(1).nullable(),
	workspaceId: z.string().max(200).nullable(),
});
export type ExistingWork = z.infer<typeof existingWorkSchema>;

/** One ticket, the task it belongs to, and the order when one was released. */
export const ticketWorkSchema = z
	.object({
		ticketId: safeIdSchema,
		taskId: safeIdSchema,
		/** Work that someone already does outside this route. */
		technicalReference: z.string().max(500).nullish(),
		work: existingWorkSchema.nullish(),
		order: technicalOrderSchema.nullish(),
	})
	.refine(
		({ taskId, order }) => !order || order.taskId === taskId,
		"The order is about another task",
	);

export type TicketWork = z.infer<typeof ticketWorkSchema>;
