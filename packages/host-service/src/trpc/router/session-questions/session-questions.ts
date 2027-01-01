import { randomUUID } from "node:crypto";
import { dirname } from "node:path";
import { TRPCError } from "@trpc/server";
import { eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { workspaces } from "../../../db/schema";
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
import { findProjectVoorman } from "./find-project-voorman";
import {
	formatAnswerMessage,
	formatAnswerMessageForVoorman,
} from "./format-answer-message";
import {
	askedBySchema,
	type QuestionSet,
	questionsFilePath,
	questionsSchema,
	readQuestionSets,
	recommendedFirst,
	updateQuestionSets,
} from "./questions-file";
import { questionsPathFor } from "./questions-path";

type AnswerResult =
	/** `to` is absent when the asking session got the answers. */
	| { status: "sent"; to?: "voorman" }
	| { status: "session-gone"; message: string }
	/** Its question window is open, but only the session itself can answer it. */
	| { status: "session-only"; message: string };

const JUST_ANSWERED_MS = 30_000;

/** What the app can do with a question window: answer it, answer by message, or only show it. */
type DialogState = "waiting" | "dismissed" | "session-only";

function dialogStateOf(
	ctx: HostServiceContext,
	set: QuestionSet,
): DialogState | undefined {
	if (set.source !== "dialog") return undefined;
	if (set.dismissedAt !== undefined) return "dismissed";
	return ctx.dialogWaiters?.isAttended(set.id) ? "waiting" : "session-only";
}

function liveWorkspaces(ctx: HostServiceContext) {
	return ctx.db
		.select({
			id: workspaces.id,
			worktreePath: workspaces.worktreePath,
		})
		.from(workspaces)
		.where(isNull(workspaces.archivedAt))
		.all();
}

/** Each questions file once: local workspaces share their project's git dir. */
async function allQuestionFiles(
	ctx: HostServiceContext,
): Promise<{ path: string; workspaceIds: Set<string> }[]> {
	const byPath = new Map<string, Set<string>>();
	for (const workspace of liveWorkspaces(ctx)) {
		const gitDir = await resolveGitDir(workspace.worktreePath);
		if (!gitDir) continue;
		const path = questionsFilePath(gitDir);
		const ids = byPath.get(path) ?? new Set<string>();
		ids.add(workspace.id);
		byPath.set(path, ids);
	}
	return [...byPath].map(([path, workspaceIds]) => ({ path, workspaceIds }));
}

async function findQuestionSetPath(
	ctx: HostServiceContext,
	id: string,
): Promise<string> {
	for (const { path, workspaceIds } of await allQuestionFiles(ctx)) {
		const sets = await readQuestionSets(path);
		if (sets?.some((set) => set.id === id && workspaceIds.has(set.workspaceId)))
			return path;
	}
	throw new TRPCError({
		code: "NOT_FOUND",
		message: `No questions with id ${id}`,
	});
}

function replaceSet(sets: QuestionSet[], next: QuestionSet): QuestionSet[] {
	return sets.map((set) => (set.id === next.id ? next : set));
}

function openSet(sets: QuestionSet[], id: string): QuestionSet {
	const set = sets.find((candidate) => candidate.id === id);
	if (!set) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `No questions with id ${id}`,
		});
	}
	if (set.status !== "open") {
		throw new TRPCError({
			code: "CONFLICT",
			message: `These questions are already ${set.status}`,
		});
	}
	return set;
}

/** Types the answers into the running voorman of the project; false when nobody got them. */
async function sendToVoorman(
	ctx: HostServiceContext,
	set: QuestionSet,
	answers: string[],
): Promise<boolean> {
	const voorman = await findProjectVoorman(ctx, set.workspaceId);
	if (!voorman) return false;
	const workspace = ctx.db
		.select({ name: workspaces.name, branch: workspaces.branch })
		.from(workspaces)
		.where(eq(workspaces.id, set.workspaceId))
		.get();
	const sent = await sendToAgent({
		terminalId: voorman.terminalId,
		workspaceId: voorman.workspaceId,
		text: formatAnswerMessageForVoorman(set, answers, workspace),
		submit: true,
		expectedAgent: expectedAgentOf(voorman),
		db: ctx.db,
		eventBus: ctx.eventBus,
		terminalAgentStore: ctx.terminalAgentStore,
		chatRuntime: () => ctx.runtime.chat?.(),
	});
	if (!("error" in sent)) return true;
	if (SESSION_GONE_KINDS.has(sent.kind)) return false;
	throw toTerminalSessionError(sent);
}

async function changeOpenSet(
	ctx: HostServiceContext,
	id: string,
	change: (set: QuestionSet) => QuestionSet,
): Promise<string> {
	const path = await findQuestionSetPath(ctx, id);
	return updateQuestionSets(path, async (sets) => {
		const set = openSet(sets, id);
		return { sets: replaceSet(sets, change(set)), result: set.workspaceId };
	});
}

async function notifyQuestion(
	ctx: HostServiceContext,
	set: QuestionSet,
): Promise<boolean> {
	const workspace = ctx.db
		.select({ name: workspaces.name, branch: workspaces.branch })
		.from(workspaces)
		.where(eq(workspaces.id, set.workspaceId))
		.get();
	const from = workspace?.name || workspace?.branch || "a session";
	const [first, ...rest] = set.questions;
	const more = rest.length > 0 ? ` (+${rest.length} more)` : "";
	try {
		const { shown } = await showDesktopNotification(ctx, {
			title: `Question from ${from}`.slice(0, 200),
			body: `${first?.question ?? ""}${more}`.slice(0, 2000),
			sound: true,
			target: {
				workspaceId: set.workspaceId,
				terminalId: set.terminalId,
				view: "sessions",
			},
		});
		return shown;
	} catch {
		return false;
	}
}

export const sessionQuestionsRouter = router({
	/** A session asks its questions; the answers come back as one message in its terminal. */
	ask: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string().min(1),
				terminalId: z.string().min(1),
				askedBy: askedBySchema.optional(),
				questions: questionsSchema,
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const path = await questionsPathFor(ctx, input.workspaceId);
			const agent = liveAgentStart(ctx.terminalAgentStore, input.terminalId);
			const reported = await reportedPlanOf(
				dirname(dirname(path)),
				input.terminalId,
				agent ?? null,
			);
			const set: QuestionSet = {
				id: randomUUID(),
				workspaceId: input.workspaceId,
				terminalId: input.terminalId,
				agent: agent ?? null,
				askedAt: Date.now(),
				askedBy: input.askedBy ?? "agent",
				reported,
				status: "open",
				questions: input.questions.map(recommendedFirst),
			};
			await updateQuestionSets(path, async (sets) => ({
				sets: [...sets, set],
				result: undefined,
			}));
			ctx.eventBus.broadcastQuestionsChanged({
				workspaceId: set.workspaceId,
				occurredAt: set.askedAt,
			});
			const notified = await notifyQuestion(ctx, set);
			return { id: set.id, notified };
		}),

	/**
	 * Open questions of every local workspace, oldest first, and the question
	 * windows the user answered in the session a moment ago.
	 */
	list: queryProcedure.query(async ({ ctx }) => {
		const justAnswered: QuestionSet[] = [];
		const answeredAfter = Date.now() - JUST_ANSWERED_MS;
		const open: (QuestionSet & {
			sessionActive: boolean;
			dialog?: DialogState;
		})[] = [];
		for (const { path, workspaceIds } of await allQuestionFiles(ctx)) {
			for (const set of (await readQuestionSets(path)) ?? []) {
				if (!workspaceIds.has(set.workspaceId)) continue;
				if (
					set.answeredFrom === "session" &&
					(set.closedAt ?? 0) > answeredAfter
				) {
					justAnswered.push(set);
				}
				if (set.status !== "open") continue;
				const dialog = dialogStateOf(ctx, set);
				open.push({
					...set,
					sessionActive: isRecordedAgentLive(ctx.terminalAgentStore, set),
					...(dialog ? { dialog } : {}),
				});
			}
		}
		return { sets: open.sort((a, b) => a.askedAt - b.askedAt), justAnswered };
	}),

	/**
	 * Sends all answers as one message to the asking terminal. When that
	 * session is gone the running voorman of the project gets them, with the
	 * questions in full. Without a voorman the questions stay open and keep
	 * the answers as a draft.
	 */
	answer: protectedProcedure
		.input(
			z.object({
				id: z.string().min(1),
				answers: z.array(z.string().trim().min(1).max(1000)).min(1).max(4),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const path = await findQuestionSetPath(ctx, input.id);
			const { outcome, workspaceId } = await updateQuestionSets(
				path,
				async (sets) => {
					const set = openSet(sets, input.id);
					if (input.answers.length !== set.questions.length) {
						throw new TRPCError({
							code: "BAD_REQUEST",
							message: `Expected ${set.questions.length} answers, got ${input.answers.length}`,
						});
					}
					const answered = (to?: "voorman") => {
						const { draft: _draft, parkedAt: _parkedAt, ...rest } = set;
						const closed: QuestionSet = {
							...rest,
							status: "answered",
							answers: input.answers,
							closedAt: Date.now(),
							...(to ? { answeredTo: to } : {}),
						};
						return {
							sets: replaceSet(sets, closed),
							result: {
								outcome: {
									status: "sent",
									...(to ? { to } : {}),
								} as AnswerResult,
								workspaceId: set.workspaceId,
							},
						};
					};
					const kept = (
						status: "session-gone" | "session-only",
						message: string,
					) => ({
						sets: replaceSet(sets, { ...set, draft: input.answers }),
						result: {
							outcome: { status, message } as AnswerResult,
							workspaceId: set.workspaceId,
						},
					});
					const gone = async (message: string) => {
						if (
							set.source !== "dialog" &&
							(await sendToVoorman(ctx, set, input.answers))
						) {
							return answered("voorman");
						}
						return kept("session-gone", message);
					};
					if (!isRecordedAgentLive(ctx.terminalAgentStore, set)) {
						return gone("No agent is running in this terminal any more");
					}
					if (set.source === "dialog" && set.dismissedAt === undefined) {
						if (await ctx.dialogWaiters?.deliver(set.id, input.answers)) {
							return answered();
						}
						return kept(
							"session-only",
							"The question is open in the session; answer it there",
						);
					}
					const sent = await sendToAgent({
						terminalId: set.terminalId,
						workspaceId: set.workspaceId,
						text: formatAnswerMessage(set.questions, input.answers),
						submit: true,
						expectedAgent: expectedAgentOf(set),
						db: ctx.db,
						eventBus: ctx.eventBus,
						terminalAgentStore: ctx.terminalAgentStore,
						chatRuntime: () => ctx.runtime.chat?.(),
					});
					if ("error" in sent) {
						if (SESSION_GONE_KINDS.has(sent.kind)) return gone(sent.error);
						throw toTerminalSessionError(sent);
					}
					return answered();
				},
			);
			if (outcome.status === "sent") {
				ctx.eventBus.broadcastQuestionsChanged({
					workspaceId,
					occurredAt: Date.now(),
				});
			}
			return outcome;
		}),

	/** Keeps the answers chosen so far, so leaving the tab or the app loses none. */
	saveDraft: protectedProcedure
		.input(
			z.object({
				id: z.string().min(1),
				answers: z.array(z.string().trim().min(1).max(1000).nullable()).max(4),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			await changeOpenSet(ctx, input.id, (set) => ({
				...set,
				draft: input.answers,
			}));
			return { saved: true as const };
		}),

	/** Puts open questions aside, or back among what waits on the user. The asking session hears nothing. */
	park: protectedProcedure
		.input(z.object({ id: z.string().min(1), parked: z.boolean() }))
		.mutation(async ({ ctx, input }) => {
			const now = Date.now();
			const workspaceId = await changeOpenSet(ctx, input.id, (set) => {
				const { parkedAt: _parkedAt, ...rest } = set;
				return input.parked ? { ...rest, parkedAt: now } : rest;
			});
			ctx.eventBus.broadcastQuestionsChanged({ workspaceId, occurredAt: now });
			return { parked: input.parked };
		}),

	/** Withdraws open questions, for an agent that no longer needs them or the foreman. */
	cancel: protectedProcedure
		.input(z.object({ id: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			const path = await findQuestionSetPath(ctx, input.id);
			const workspaceId = await updateQuestionSets(path, async (sets) => {
				const set = openSet(sets, input.id);
				const cancelled: QuestionSet = {
					...set,
					status: "cancelled",
					closedAt: Date.now(),
				};
				return { sets: replaceSet(sets, cancelled), result: set.workspaceId };
			});
			ctx.dialogWaiters?.release(input.id);
			ctx.eventBus.broadcastQuestionsChanged({
				workspaceId,
				occurredAt: Date.now(),
			});
			return { cancelled: true as const };
		}),
});
