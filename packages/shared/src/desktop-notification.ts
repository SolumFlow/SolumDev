import { z } from "zod";

export const desktopNotificationSchema = z.object({
	title: z.string().trim().min(1).max(200),
	body: z.string().max(2000).optional(),
	sound: z.boolean().default(false),
	target: z
		.object({
			workspaceId: z.string().min(1),
			terminalId: z.string().min(1),
			view: z.enum(["sessions", "for-you"]).optional(),
			/** With view "for-you": the plan folder to open. */
			plan: z.string().trim().min(1).max(200).optional(),
			/** With view "for-you": the tab to open instead of a plan. */
			tab: z.enum(["report"]).optional(),
		})
		.optional(),
});

export type DesktopNotification = z.infer<typeof desktopNotificationSchema>;
