import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { openProposals } from "../../../proposals/open-proposals";
import { safeIdSchema, text } from "../../../proposals/proposal-schema";
import { researchReportSchema } from "../../../proposals/research-report";
import type { HostServiceContext } from "../../../types";
import { httpsUrl } from "../../../utils/https-url";
import { protectedProcedure, router } from "../../index";

const MINUTE_MS = 60_000;

function isTimeZone(value: string): boolean {
	try {
		new Intl.DateTimeFormat("sv-SE", { timeZone: value });
		return true;
	} catch {
		return false;
	}
}

const claimId = z.string().uuid();
const leaseMinutes = z.number().int().min(5).max(720).default(120);

const open = (ctx: HostServiceContext) =>
	openProposals(resolveAppHomeDir(), ctx.organizationId);

/**
 * The bookkeeping of the weekly research. It starts no session and makes no
 * task: the session that holds the round does the work and records it here.
 */
export const researchRoundsRouter = router({
	claim: protectedProcedure
		.input(
			z.object({
				type: safeIdSchema.default("weekly"),
				holder: text(200),
				leaseMinutes,
				timeZone: z
					.string()
					.refine(isTimeZone, "Not a known time zone")
					.optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const { rounds } = await open(ctx);
			return rounds.claim({
				type: input.type,
				holder: input.holder,
				leaseMs: input.leaseMinutes * MINUTE_MS,
				timeZone: input.timeZone,
			});
		}),

	heartbeat: protectedProcedure
		.input(z.object({ claimId, leaseMinutes }))
		.mutation(async ({ ctx, input }) => {
			const { rounds } = await open(ctx);
			return rounds.heartbeat(input.claimId, input.leaseMinutes * MINUTE_MS);
		}),

	/** Stores the report and says which proposals may be offered. */
	recordResearch: protectedProcedure
		.input(z.object({ claimId, report: researchReportSchema }))
		.mutation(async ({ ctx, input }) => {
			const { rounds, service } = await open(ctx);
			const list = await service?.list();
			if (list && !(list.reachable && list.allowed)) {
				throw new TRPCError({
					code: "PRECONDITION_FAILED",
					message:
						"The earlier decisions cannot be read now, so nothing was recorded. Try again later",
				});
			}
			return rounds.recordResearch(
				input.claimId,
				input.report,
				list?.proposals ?? null,
			);
		}),

	recordReport: protectedProcedure
		.input(
			z.object({
				claimId,
				id: text(200),
				version: z.number().int().min(1).default(1),
				url: httpsUrl.nullish(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const { rounds } = await open(ctx);
			const { id, version, url } = input;
			return rounds.recordReport(input.claimId, {
				id,
				version,
				url: url ?? null,
			});
		}),

	recordTask: protectedProcedure
		.input(z.object({ claimId, recognitionKey: text(200), taskId: text(200) }))
		.mutation(async ({ ctx, input }) => {
			const { rounds } = await open(ctx);
			return rounds.recordTask(
				input.claimId,
				input.recognitionKey,
				input.taskId,
			);
		}),

	finish: protectedProcedure
		.input(
			z.object({
				claimId,
				/** Part of the weekly allowance this round took. */
				usagePercent: z.number().min(0).max(100).nullish(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const { rounds } = await open(ctx);
			const result = await rounds.finish(
				input.claimId,
				input.usagePercent ?? null,
			);
			if (result.kind === "ok") {
				ctx.eventBus.broadcastProposalsChanged({
					organizationId: ctx.organizationId,
					occurredAt: Date.now(),
				});
			}
			return result;
		}),
});
