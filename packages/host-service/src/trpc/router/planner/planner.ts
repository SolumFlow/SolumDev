import { z } from "zod";
import {
	readPlannerBoard,
	readWatchdogAlarm,
} from "../../../planner/board/read-planner-board";
import type { HostServiceContext } from "../../../types";
import { protectedProcedure, queryProcedure, router } from "../../index";
import {
	acceptPlannerCommand,
	boardCommandSchema,
	dedupeKeySchema,
	readNotification,
} from "./planner-commands";

const changed = (ctx: HostServiceContext) => (projectIds: string[]) => {
	for (const projectId of projectIds) {
		ctx.eventBus.broadcastPlannerChanged({ projectId, occurredAt: Date.now() });
	}
};

export const plannerRouter = router({
	/** What the planner decided and why, its places, its sources and what it watches. */
	board: queryProcedure.query(async ({ ctx }) => {
		const planner = ctx.planner;
		const watchdog = planner
			? await readWatchdogAlarm(planner.paths.alarmFile)
			: null;
		await planner?.ready;
		return readPlannerBoard(
			{
				mode: planner?.mode ?? "off",
				problem: planner?.problem ?? null,
				config: planner?.config ?? null,
				db: planner?.db ?? null,
				holder: planner?.holder ?? "",
				projectIds: planner?.projectIds ?? [],
				hostProjects: planner?.hostProjects ?? {},
				watchdog,
			},
			Date.now(),
		);
	}),

	/** A choice for the coordinator's next round. The same key twice adds nothing. */
	command: protectedProcedure
		.input(
			z.object({ dedupeKey: dedupeKeySchema, command: boardCommandSchema }),
		)
		.mutation(({ ctx, input }) =>
			acceptPlannerCommand({
				planner: ctx.planner,
				command: input.command,
				dedupeKey: input.dedupeKey,
				organizationId: ctx.organizationId,
				now: Date.now(),
				onChanged: changed(ctx),
			}),
		),

	/** The emergency stop on or off; the app asks for confirmation in the row first. */
	emergencyStop: protectedProcedure
		.input(
			z.object({
				dedupeKey: dedupeKeySchema,
				on: z.boolean(),
				confirmed: z.literal(true),
			}),
		)
		.mutation(({ ctx, input }) =>
			acceptPlannerCommand({
				planner: ctx.planner,
				command: {
					kind: input.on ? "emergency-stop-on" : "emergency-stop-off",
				},
				dedupeKey: input.dedupeKey,
				organizationId: ctx.organizationId,
				now: Date.now(),
				onChanged: changed(ctx),
			}),
		),

	/**
	 * Off or read-only, without a restart. The simulation and a mode the environment names
	 * are not the app's to change, and the answer says so.
	 */
	setMode: protectedProcedure
		.input(z.object({ mode: z.enum(["off", "read-only"]) }))
		.mutation(async ({ ctx, input }) => {
			const planner = ctx.planner;
			if (!planner) return { refused: "no-planner" as const };
			const before = [...planner.projectIds];
			const answer = await planner.setMode(input.mode);
			if ("changed" in answer && answer.changed) {
				changed(ctx)([...new Set([...before, ...planner.projectIds])]);
			}
			return answer;
		}),

	/** Reading is separate from delivery. */
	markRead: protectedProcedure
		.input(z.object({ id: z.string().regex(/^ntf_[0-9a-f]{24}$/) }))
		.mutation(async ({ ctx, input }) => {
			const result = await readNotification({
				planner: ctx.planner,
				id: input.id,
				now: Date.now(),
			});
			if (result.marked) changed(ctx)([...(ctx.planner?.projectIds ?? [])]);
			return result;
		}),
});
