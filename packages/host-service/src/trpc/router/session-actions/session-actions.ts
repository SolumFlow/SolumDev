import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { projects, workspaces } from "../../../db/schema";
import { getToolEnvironment } from "../../../terminal/clean-shell-env";
import {
	expectedAgentOf,
	isRecordedAgentLive,
	liveAgentStart,
} from "../../../terminal-agents/recorded-agent-start";
import { sendToAgent } from "../../../terminal-agents/send-to-agent";
import type { HostServiceContext } from "../../../types";
import { protectedProcedure, queryProcedure, router } from "../../index";
import { showDesktopNotification } from "../notifications/show-desktop-notification";
import { reportedPlanOf } from "../session-progress/terminal-progress-file";
import { resolveGitDir } from "../session-status/read-status-files";
import { SESSION_GONE_KINDS } from "../session-status/send-session-message";
import { toTerminalSessionError } from "../terminal/errors";
import {
	type Action,
	actionInputSchema,
	actionsFilePath,
	createdBySchema,
	readActions,
	updateActions,
} from "./actions-file";
import { formatActionReply } from "./format-action-reply";
import { resolveCommonGitDir } from "./resolve-common-git-dir";
import {
	createOpRunner,
	DEFAULT_SECRET_VAULT,
	type OpRunner,
	storeSecretIn1Password,
} from "./store-secret-in-1password";

export type ListedAction = Action & { sessionActive: boolean };

function workspaceRow(ctx: HostServiceContext, workspaceId: string) {
	return ctx.db
		.select({
			projectId: workspaces.projectId,
			name: workspaces.name,
			branch: workspaces.branch,
		})
		.from(workspaces)
		.where(eq(workspaces.id, workspaceId))
		.get();
}

async function actionsPathFor(
	ctx: HostServiceContext,
	workspaceId: string,
): Promise<string> {
	let root: string;
	try {
		root = ctx.runtime.filesystem.resolveWorkspaceRoot(workspaceId);
	} catch {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Workspace not found: ${workspaceId}`,
		});
	}
	const commonDir = await resolveCommonGitDir(root);
	if (!commonDir) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `The workspace has no git directory: ${root}`,
		});
	}
	return actionsFilePath(commonDir);
}

/**
 * Each shared git dir once. A project's files live there, so they are
 * found from the main checkout even when every workspace is gone.
 */
export async function allCommonGitDirs(
	ctx: HostServiceContext,
): Promise<string[]> {
	const roots = [
		...ctx.db.select({ path: projects.repoPath }).from(projects).all(),
		...ctx.db
			.select({ path: workspaces.worktreePath })
			.from(workspaces)
			.where(isNull(workspaces.archivedAt))
			.all(),
	];
	const dirs = new Set<string>();
	for (const { path } of roots) {
		const commonDir = await resolveCommonGitDir(path);
		if (commonDir) dirs.add(commonDir);
	}
	return [...dirs];
}

async function allActionFiles(ctx: HostServiceContext): Promise<string[]> {
	return (await allCommonGitDirs(ctx)).map(actionsFilePath);
}

async function findActionPath(
	ctx: HostServiceContext,
	id: string,
): Promise<string> {
	for (const path of await allActionFiles(ctx)) {
		if ((await readActions(path))?.some((action) => action.id === id))
			return path;
	}
	throw new TRPCError({
		code: "NOT_FOUND",
		message: `No action with id ${id}`,
	});
}

function openAction(actions: Action[], id: string): Action {
	const action = actions.find((candidate) => candidate.id === id);
	if (!action) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `No action with id ${id}`,
		});
	}
	if (action.status !== "open") {
		throw new TRPCError({
			code: "CONFLICT",
			message: `This action is already ${action.status}`,
		});
	}
	return action;
}

function replaceAction(actions: Action[], next: Action): Action[] {
	return actions.map((action) => (action.id === next.id ? next : action));
}

/** False when the asking session is gone; the action closes all the same. */
async function deliverReply(
	ctx: HostServiceContext,
	action: Action,
): Promise<boolean> {
	if (!isRecordedAgentLive(ctx.terminalAgentStore, action)) return false;
	const sent = await sendToAgent({
		terminalId: action.terminalId,
		workspaceId: action.workspaceId,
		text: formatActionReply(action),
		submit: true,
		expectedAgent: expectedAgentOf(action),
		db: ctx.db,
		eventBus: ctx.eventBus,
		terminalAgentStore: ctx.terminalAgentStore,
		chatRuntime: () => ctx.runtime.chat?.(),
	});
	if (!("error" in sent)) return true;
	if (SESSION_GONE_KINDS.has(sent.kind)) return false;
	throw toTerminalSessionError(sent);
}

async function notifyAction(
	ctx: HostServiceContext,
	action: Action,
): Promise<boolean> {
	const workspace = workspaceRow(ctx, action.workspaceId);
	const from = workspace?.name || workspace?.branch || "a session";
	try {
		const { shown } = await showDesktopNotification(ctx, {
			title: `Action for you from ${from}`.slice(0, 200),
			body: action.title,
			sound: true,
			target: {
				workspaceId: action.workspaceId,
				terminalId: action.terminalId,
				view: "for-you",
				...(action.plan ? { plan: action.plan } : {}),
			},
		});
		return shown;
	} catch {
		return false;
	}
}

function changed(ctx: HostServiceContext, workspaceId: string): void {
	ctx.eventBus.broadcastActionsChanged({ workspaceId, occurredAt: Date.now() });
}

const closeInput = z.object({
	id: z.string().min(1),
	note: z.string().trim().max(1000).optional(),
	/** False when the session itself closes it, for instance after closing the source. */
	notify: z.boolean().default(true),
});

async function closeAction(
	ctx: HostServiceContext,
	input: z.infer<typeof closeInput> & { secretRef?: string },
	status: "done" | "cancelled",
): Promise<{ status: typeof status; delivered: boolean }> {
	const path = await findActionPath(ctx, input.id);
	const closed = await updateActions(path, async (actions) => {
		const action = openAction(actions, input.id);
		const next: Action = {
			...action,
			status,
			closedAt: Date.now(),
			...(input.note ? { note: input.note } : {}),
			...(input.secretRef ? { secretRef: input.secretRef } : {}),
		};
		next.delivered = input.notify ? await deliverReply(ctx, next) : true;
		return { actions: replaceAction(actions, next), result: next };
	});
	changed(ctx, closed.workspaceId);
	return { status, delivered: closed.delivered ?? false };
}

export async function storeActionSecret(
	ctx: HostServiceContext,
	input: { id: string; value: string; vault?: string },
	opRunner: () => Promise<OpRunner>,
): Promise<{ secretRef: string }> {
	try {
		const path = await findActionPath(ctx, input.id);
		const action = openAction((await readActions(path)) ?? [], input.id);
		if (!action.secret) {
			throw new TRPCError({
				code: "BAD_REQUEST",
				message: "This action does not ask for a secret",
			});
		}
		const target = {
			vault: input.vault ?? DEFAULT_SECRET_VAULT,
			item: action.secret.item,
			field: action.secret.field,
		};
		const secretRef = await storeSecretIn1Password(
			target,
			input.value,
			await opRunner(),
		);
		await updateActions(path, async (actions) => ({
			actions: replaceAction(actions, {
				...openAction(actions, input.id),
				secretRef,
			}),
			result: undefined,
		}));
		changed(ctx, action.workspaceId);
		return { secretRef };
	} catch (error) {
		if (error instanceof TRPCError && error.code !== "INTERNAL_SERVER_ERROR")
			throw error;
		const message = error instanceof Error ? error.message : String(error);
		throw new TRPCError({
			code: "PRECONDITION_FAILED",
			message: message.split(input.value).join("[hidden]"),
		});
	}
}

export const sessionActionsRouter = router({
	/** A session puts down something only the user can do; the reply comes back to its terminal. */
	add: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string().min(1),
				terminalId: z.string().min(1),
				createdBy: createdBySchema.optional(),
				action: actionInputSchema,
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const path = await actionsPathFor(ctx, input.workspaceId);
			const agent = liveAgentStart(ctx.terminalAgentStore, input.terminalId);
			const gitDir = await resolveGitDir(
				ctx.runtime.filesystem.resolveWorkspaceRoot(input.workspaceId),
			).catch(() => null);
			const reported = gitDir
				? await reportedPlanOf(gitDir, input.terminalId, agent ?? null)
				: null;
			const action: Action = {
				...input.action,
				reported,
				id: randomUUID(),
				projectId: workspaceRow(ctx, input.workspaceId)?.projectId ?? null,
				workspaceId: input.workspaceId,
				terminalId: input.terminalId,
				agent: agent ?? null,
				createdAt: Date.now(),
				createdBy: input.createdBy ?? "agent",
				status: "open",
				ready: !input.action.waitsFor,
			};
			await updateActions(path, async (actions) => ({
				actions: [...actions, action],
				result: undefined,
			}));
			changed(ctx, action.workspaceId);
			const notified = await notifyAction(ctx, action);
			return { id: action.id, notified };
		}),

	/**
	 * Open actions of every project, oldest first. `answered` gives the
	 * closed ones whose reply never reached the asking session.
	 */
	list: queryProcedure
		.input(
			z
				.object({
					projectId: z.string().min(1).optional(),
					plan: z.string().min(1).optional(),
					answered: z.boolean().optional(),
					includeClosed: z.boolean().optional(),
				})
				.optional(),
		)
		.query(async ({ ctx, input }) => {
			const found: ListedAction[] = [];
			for (const path of await allActionFiles(ctx)) {
				for (const action of (await readActions(path)) ?? []) {
					if (input?.projectId && action.projectId !== input.projectId)
						continue;
					if (input?.plan && action.plan !== input.plan) continue;
					if (input?.answered) {
						if (action.status === "open" || action.delivered !== false)
							continue;
					} else if (action.status !== "open" && !input?.includeClosed) {
						continue;
					}
					found.push({
						...action,
						sessionActive: isRecordedAgentLive(ctx.terminalAgentStore, action),
					});
				}
			}
			return { actions: found.sort((a, b) => a.createdAt - b.createdAt) };
		}),

	/** Lets an action that waited for a release or another event be done now. */
	ready: protectedProcedure
		.input(z.object({ id: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			const path = await findActionPath(ctx, input.id);
			const workspaceId = await updateActions(path, async (actions) => {
				const action = openAction(actions, input.id);
				return {
					actions: replaceAction(actions, { ...action, ready: true }),
					result: action.workspaceId,
				};
			});
			changed(ctx, workspaceId);
			return { ready: true as const };
		}),

	complete: protectedProcedure
		.input(
			closeInput.extend({
				secretRef: z
					.string()
					.regex(/^op:\/\/[^\s]+$/, "Only an op:// reference")
					.max(500)
					.optional(),
			}),
		)
		.mutation(({ ctx, input }) => closeAction(ctx, input, "done")),

	cancel: protectedProcedure
		.input(closeInput)
		.mutation(({ ctx, input }) => closeAction(ctx, input, "cancelled")),

	/**
	 * Saves the action's secret in 1Password and keeps only its `op://`
	 * reference. Every failure is a client error: a 500 would make Sentry
	 * attach the request body, which holds the value.
	 */
	storeSecret: protectedProcedure
		.input(
			z.object({
				id: z.string().min(1),
				value: z.string().min(1).max(10_000),
				vault: z.string().trim().min(1).max(200).optional(),
			}),
		)
		.mutation(async ({ ctx, input }) =>
			storeActionSecret(ctx, input, async () =>
				createOpRunner("op", await getToolEnvironment()),
			),
		),

	/** The exit code of the action's command, reported by the line typed after it. */
	recordRun: protectedProcedure
		.input(z.object({ id: z.string().min(1), exitCode: z.number().int() }))
		.mutation(async ({ ctx, input }) => {
			const path = await findActionPath(ctx, input.id);
			const workspaceId = await updateActions(path, async (actions) => {
				const action = actions.find((candidate) => candidate.id === input.id);
				if (!action) {
					throw new TRPCError({
						code: "NOT_FOUND",
						message: `No action with id ${input.id}`,
					});
				}
				const next: Action = {
					...action,
					runResult: { exitCode: input.exitCode, at: Date.now() },
				};
				return {
					actions: replaceAction(actions, next),
					result: action.workspaceId,
				};
			});
			changed(ctx, workspaceId);
			return { recorded: true as const };
		}),
});
