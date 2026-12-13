import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { workspaces } from "../../../db/schema";
import { liveAgentStart } from "../../../terminal-agents/recorded-agent-start";
import type { HostServiceContext } from "../../../types";
import { protectedProcedure, router } from "../../index";
import { forgetPlanProgress } from "../plan-progress/plan-progress";
import { resolveCommonGitDir } from "../session-actions/resolve-common-git-dir";
import { resolveGitDir } from "../session-status/read-status-files";
import { findOtherSessionsOnPhase } from "./other-sessions-on-phase";
import { planLinksPath, recordPlanLink } from "./plan-links-file";
import {
	mergeProgress,
	PROGRESS_STATES,
	progressRefSchema,
	readTerminalProgress,
	removeTerminalProgress,
	TERMINAL_ID_PATTERN,
	writeTerminalProgress,
} from "./terminal-progress-file";

function workspaceRoot(ctx: HostServiceContext, workspaceId: string): string {
	try {
		return ctx.runtime.filesystem.resolveWorkspaceRoot(workspaceId);
	} catch {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Workspace not found: ${workspaceId}`,
		});
	}
}

async function gitDirOf(
	ctx: HostServiceContext,
	workspaceId: string,
): Promise<string> {
	const root = workspaceRoot(ctx, workspaceId);
	const gitDir = await resolveGitDir(root);
	if (!gitDir) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `The workspace has no git directory: ${root}`,
		});
	}
	return gitDir;
}

async function linkPullRequest(
	ctx: HostServiceContext,
	workspaceId: string,
	link: Parameters<typeof recordPlanLink>[1],
): Promise<void> {
	const commonDir = await resolveCommonGitDir(workspaceRoot(ctx, workspaceId));
	if (!commonDir) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: "The workspace has no git directory",
		});
	}
	await recordPlanLink(planLinksPath(commonDir), link);
}

/**
 * Which plan and phase a terminal works on is part of the plan list, so a
 * change there reads the plans again. A new PR link needs no new read.
 */
function plansChanged(
	ctx: HostServiceContext,
	workspaceId: string,
	{ links = false } = {},
): void {
	const projectId = ctx.db
		.select({ projectId: workspaces.projectId })
		.from(workspaces)
		.where(eq(workspaces.id, workspaceId))
		.get()?.projectId;
	if (!projectId) return;
	if (!links) forgetPlanProgress(projectId);
	ctx.eventBus.broadcastPlanProgressChanged({
		projectId,
		occurredAt: Date.now(),
	});
}

const writes = new Map<string, Promise<unknown>>();

/** One write at a time per terminal, so two quick reports never lose a field. */
function oneAtATime<T>(key: string, work: () => Promise<T>): Promise<T> {
	const previous = writes.get(key) ?? Promise.resolve();
	const next = previous.catch(() => undefined).then(work);
	writes.set(key, next);
	const forget = () => {
		if (writes.get(key) === next) writes.delete(key);
	};
	next.then(forget, forget);
	return next;
}

const text = (max: number) => z.string().trim().max(max).nullish();

/** What one terminal's session works on, written by the session, read by the app. */
export const sessionProgressRouter = router({
	/**
	 * Merges the given fields into the terminal's progress file. The host adds
	 * which agent start reports, so a later agent in the terminal starts over.
	 */
	report: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string().min(1),
				terminalId: z.string().regex(TERMINAL_ID_PATTERN),
				plan: text(200),
				phase: z
					.object({
						current: z.number().int().min(0),
						total: z.number().int().min(1).nullish(),
						name: text(200),
					})
					.nullish(),
				state: z.enum(PROGRESS_STATES).nullish(),
				ref: progressRefSchema.nullish(),
				step: text(500),
				needs: text(300),
				role: text(50),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const gitDir = await gitDirOf(ctx, input.workspaceId);
			const { workspaceId, terminalId, ...fields } = input;
			const update = Object.fromEntries(
				Object.entries(fields)
					.filter(([, value]) => value !== undefined)
					.map(([key, value]) => [key, value === "" ? null : value]),
			);
			return oneAtATime(`${gitDir}:${terminalId}`, async () => {
				const previous = await readTerminalProgress(gitDir, terminalId);
				const next = mergeProgress(previous, update, {
					terminalId,
					workspaceId,
					agent: liveAgentStart(ctx.terminalAgentStore, terminalId) ?? null,
					now: new Date(),
				});
				await writeTerminalProgress(gitDir, next);
				if (
					previous?.plan !== next.plan ||
					previous?.phase?.current !== next.phase?.current ||
					previous?.agent?.startedAt !== next.agent?.startedAt
				) {
					plansChanged(ctx, workspaceId);
				}
				const claimsPhase =
					update.plan !== undefined || update.phase !== undefined;
				const othersOnPhase =
					claimsPhase && next.plan && next.phase
						? await findOtherSessionsOnPhase(ctx, {
								workspaceId,
								terminalId,
								plan: next.plan,
								phase: next.phase.current,
							}).catch((error) => {
								console.warn("[session-progress] claims not read", error);
								return [];
							})
						: [];
				const pr = next.ref?.kind === "pr" ? Number(next.ref.id) : Number.NaN;
				if (next.plan && next.phase && Number.isInteger(pr) && pr > 0) {
					// The report is saved; a link that fails is tried again by the next report.
					await linkPullRequest(ctx, workspaceId, {
						plan: next.plan,
						phases: [next.phase.current],
						repo: next.ref?.repo ?? null,
						number: pr,
					})
						.then(() => plansChanged(ctx, workspaceId, { links: true }))
						.catch((error) => {
							console.warn("[session-progress] PR link not saved", error);
						});
				}
				return {
					progress: next,
					agentKnown: next.agent !== null,
					othersOnPhase,
				};
			});
		}),

	/**
	 * Says that a PR belongs to these phases of a plan, such as one PR for
	 * phases 4 and 8. A session's own report with a PR does this for its phase.
	 */
	linkPullRequest: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string().min(1),
				plan: z.string().trim().min(1).max(200),
				phases: z.array(z.number().int().min(0)).min(1).max(50),
				number: z.number().int().min(1),
				repo: z.string().trim().min(1).max(200).nullish(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			await linkPullRequest(ctx, input.workspaceId, {
				plan: input.plan,
				phases: input.phases,
				repo: input.repo ?? null,
				number: input.number,
			});
			plansChanged(ctx, input.workspaceId, { links: true });
			return { linked: true as const };
		}),

	/** The session is done: its progress file goes. */
	clear: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string().min(1),
				terminalId: z.string().regex(TERMINAL_ID_PATTERN),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const gitDir = await gitDirOf(ctx, input.workspaceId);
			await oneAtATime(`${gitDir}:${input.terminalId}`, () =>
				removeTerminalProgress(gitDir, input.terminalId),
			);
			plansChanged(ctx, input.workspaceId);
			return { cleared: true as const };
		}),
});
