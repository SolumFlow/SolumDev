import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { RETRY_MS } from "../../../proposals/choice-sender";
import type { LinkedActions } from "../../../proposals/linked-actions";
import {
	type OpenProposals,
	openProposals,
} from "../../../proposals/open-proposals";
import {
	decisionCommandSchema,
	safeIdSchema,
} from "../../../proposals/proposal-schema";
import type {
	ProposalList,
	ProposalService,
} from "../../../proposals/proposal-service";
import {
	type RoundSummary,
	summarizeRounds,
} from "../../../proposals/round-summary";
import type { HostServiceContext } from "../../../types";
import { protectedProcedure, queryProcedure, router } from "../../index";
import { researchRoundsRouter } from "./research-rounds-router";

function open(ctx: HostServiceContext): Promise<OpenProposals> {
	return openProposals(resolveAppHomeDir(), ctx.organizationId);
}

async function writable(ctx: HostServiceContext): Promise<ProposalService> {
	const { service } = await open(ctx);
	if (!service) {
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message: "Proposals cannot be decided on in this mode",
		});
	}
	return service;
}

function changed(ctx: HostServiceContext): void {
	ctx.eventBus.broadcastProposalsChanged({
		organizationId: ctx.organizationId,
		occurredAt: Date.now(),
	});
}

export const proposalsRouter = router({
	rounds: researchRoundsRouter,

	/**
	 * `list` is null when no source is connected in this mode. `linked` holds the
	 * Linear issues instead, as long as the user decides there. `round` is the
	 * last finished research round.
	 */
	list: queryProcedure
		.input(
			z
				.object({
					/** Reads Linear again, however short ago the last time was. */
					fresh: z.boolean().optional(),
				})
				.optional(),
		)
		.query(
			async ({
				ctx,
				input,
			}): Promise<
				Pick<OpenProposals, "mode" | "problem"> & {
					list: ProposalList | null;
					linked: LinkedActions | null;
					round: RoundSummary | null;
				}
			> => {
				const { mode, problem, service, linearLabel, rounds } = await open(ctx);
				const finished = mode === "off" ? [] : await rounds.finished();
				if (!service) {
					const linked = linearLabel
						? ((await ctx.linkedActions?.read(linearLabel, input)) ?? null)
						: null;
					return {
						mode,
						problem,
						list: null,
						linked,
						round: summarizeRounds(finished, null),
					};
				}
				const list = await service.list();
				const next = await service.nextAttemptAt(RETRY_MS);
				if (next !== null) ctx.choiceSender?.wake(next);
				const round = list.allowed
					? summarizeRounds(finished, list.proposals)
					: null;
				return { mode, problem, list, linked: null, round };
			},
		),

	/**
	 * Stores the user's choice and offers it to the source. It starts no
	 * session and no build: a confirmed `plan` is an order at the source.
	 */
	decide: protectedProcedure
		.input(
			z.object({
				command: decisionCommandSchema,
				/** False keeps the choice here for a few seconds, so it can be undone. */
				send: z.boolean().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const service = await writable(ctx);
			const result = await service.decide(input.command, { send: input.send });
			if (result.kind === "pending" && result.pending.heldUntil !== null) {
				ctx.choiceSender?.wake(result.pending.heldUntil);
			}
			changed(ctx);
			return result;
		}),

	/** False when the choice may already have reached the source. */
	withdrawPending: protectedProcedure
		.input(z.object({ proposalId: safeIdSchema }))
		.mutation(async ({ ctx, input }) => {
			const service = await writable(ctx);
			const withdrawn = await service.withdrawPending(input.proposalId);
			changed(ctx);
			return { withdrawn };
		}),

	retryPending: protectedProcedure.mutation(async ({ ctx }) => {
		const service = await writable(ctx);
		const results = await service.retryPending();
		if (results.length > 0) changed(ctx);
		return { results };
	}),

	/** Takes away the notice about waiting choices that could not be read. */
	acknowledgeLostChoices: protectedProcedure.mutation(async ({ ctx }) => {
		const service = await writable(ctx);
		await service.acknowledgeLostChoices();
		changed(ctx);
		return { acknowledged: true as const };
	}),

	/** Wipes the local copy on sign-out or another account; the source keeps its own. */
	clearAccount: protectedProcedure.mutation(async ({ ctx }) => {
		const { service, rounds } = await open(ctx);
		await service?.clear();
		await rounds.clear();
		ctx.linkedActions?.clear();
		changed(ctx);
		return { cleared: service !== null };
	}),
});
