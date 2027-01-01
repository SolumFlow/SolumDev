import { randomUUID } from "node:crypto";
import { dirname } from "node:path";
import { eq } from "drizzle-orm";
import { terminalSessions } from "../../../db/schema";
import {
	isRecordedAgentLive,
	liveAgentStart,
} from "../../../terminal-agents/recorded-agent-start";
import type { HostServiceContext } from "../../../types";
import { reportedPlanOf } from "../session-progress/terminal-progress-file";
import type { DialogWindow } from "./dialog-window";
import {
	type QuestionSet,
	readQuestionSets,
	updateQuestionSets,
} from "./questions-file";
import { questionsPathFor } from "./questions-path";

export type DialogContext = Pick<
	HostServiceContext,
	"db" | "runtime" | "eventBus" | "terminalAgentStore" | "dialogWaiters"
>;

const MAX_OPEN_PER_TERMINAL = 8;

function isOpenDialogOf(terminalId: string) {
	return (set: QuestionSet) =>
		set.source === "dialog" &&
		set.status === "open" &&
		set.terminalId === terminalId;
}

function workspaceOfTerminal(
	ctx: DialogContext,
	terminalId: string,
): string | undefined {
	const session = ctx.db
		.select({ workspaceId: terminalSessions.originWorkspaceId })
		.from(terminalSessions)
		.where(eq(terminalSessions.id, terminalId))
		.get();
	return session?.workspaceId ?? undefined;
}

/** Null for a workspace that cannot keep questions, such as one without git. */
function pathOf(
	ctx: DialogContext,
	workspaceId: string,
): Promise<string | null> {
	return questionsPathFor(ctx, workspaceId).catch(() => null);
}

function cancelled(set: QuestionSet, now: number): QuestionSet {
	return { ...set, status: "cancelled", closedAt: now };
}

/** Changes the open windows of a terminal that `change` returns a new version of. */
async function changeDialogs(
	ctx: DialogContext,
	target: { terminalId: string; workspaceId: string },
	change: (set: QuestionSet, now: number) => QuestionSet | null,
): Promise<void> {
	const path = await pathOf(ctx, target.workspaceId);
	if (!path) return;
	const isCandidate = isOpenDialogOf(target.terminalId);
	const known = await readQuestionSets(path);
	if (!known?.some((set) => isCandidate(set) && change(set, 0))) return;
	const now = Date.now();
	const closed = await updateQuestionSets(path, async (sets) => {
		const closedIds: string[] = [];
		const next = sets.map((set) => {
			const changed = isCandidate(set) ? change(set, now) : null;
			if (changed && changed.status !== "open") closedIds.push(set.id);
			return changed ?? set;
		});
		return { sets: next, result: closedIds };
	});
	for (const id of closed) ctx.dialogWaiters?.release(id);
	ctx.eventBus.broadcastQuestionsChanged({
		workspaceId: target.workspaceId,
		occurredAt: now,
	});
}

/** Records the window a session just opened; null when it cannot be kept. */
export async function openDialog(
	ctx: DialogContext,
	terminalId: string,
	window: DialogWindow,
): Promise<QuestionSet | null> {
	const workspaceId = workspaceOfTerminal(ctx, terminalId);
	if (!workspaceId) return null;
	const path = await pathOf(ctx, workspaceId);
	if (!path) return null;
	const agent = liveAgentStart(ctx.terminalAgentStore, terminalId);
	const set: QuestionSet = {
		id: randomUUID(),
		workspaceId,
		terminalId,
		...(agent ? { agent } : {}),
		askedAt: Date.now(),
		askedBy: "agent",
		reported: await reportedPlanOf(
			dirname(dirname(path)),
			terminalId,
			agent ?? null,
		),
		status: "open",
		questions: window.questions,
		source: "dialog",
		fingerprint: window.fingerprint,
		...(window.sessionId ? { sessionId: window.sessionId } : {}),
	};
	await updateQuestionSets(path, async (sets) => {
		const mine = sets.filter(isOpenDialogOf(terminalId));
		const outdated = new Set([
			...mine.filter((other) => other.fingerprint === set.fingerprint),
			...mine.slice(0, Math.max(0, mine.length + 1 - MAX_OPEN_PER_TERMINAL)),
		]);
		return {
			sets: [
				...sets.map((other) =>
					outdated.has(other) ? cancelled(other, set.askedAt) : other,
				),
				set,
			],
			result: undefined,
		};
	});
	ctx.eventBus.broadcastQuestionsChanged({
		workspaceId,
		occurredAt: set.askedAt,
	});
	return set;
}

/** The newest record of a window, open or closed. */
export async function findDialog(
	ctx: DialogContext,
	terminalId: string,
	fingerprint: string,
): Promise<QuestionSet | null> {
	const workspaceId = workspaceOfTerminal(ctx, terminalId);
	if (!workspaceId) return null;
	const path = await pathOf(ctx, workspaceId);
	const sets = path ? await readQuestionSets(path) : null;
	return (
		sets
			?.filter(
				(set) =>
					set.source === "dialog" &&
					set.terminalId === terminalId &&
					set.fingerprint === fingerprint,
			)
			.at(-1) ?? null
	);
}

/** The user answered in the session itself. */
export async function closeAnsweredDialog(
	ctx: DialogContext,
	terminalId: string,
	window: DialogWindow,
): Promise<void> {
	const workspaceId = workspaceOfTerminal(ctx, terminalId);
	if (!workspaceId) return;
	await changeDialogs(ctx, { terminalId, workspaceId }, (set, now) => {
		if (set.fingerprint !== window.fingerprint) return null;
		const { draft: _draft, parkedAt: _parkedAt, ...rest } = set;
		return {
			...rest,
			status: "answered",
			answers: window.answers ?? [],
			answeredFrom: "session",
			closedAt: now,
		};
	});
}

/** The user closed the window without an answer; the question itself still stands. */
export async function dismissDialog(
	ctx: DialogContext,
	terminalId: string,
	window: DialogWindow,
): Promise<void> {
	const workspaceId = workspaceOfTerminal(ctx, terminalId);
	if (!workspaceId) return;
	await changeDialogs(ctx, { terminalId, workspaceId }, (set, now) =>
		set.fingerprint === window.fingerprint && set.dismissedAt === undefined
			? { ...set, dismissedAt: now }
			: null,
	);
}

interface SessionEventTarget {
	terminalId: string;
	workspaceId: string;
	/** The session the event came from. */
	sessionId?: string;
}

/**
 * A command in a session can start a second Claude in the same terminal. Its
 * events say nothing about a window that the first one still holds open.
 */
function isHeldByAnotherSession(
	ctx: DialogContext,
	set: QuestionSet,
	sessionId: string | undefined,
): boolean {
	return (
		sessionId !== undefined &&
		set.sessionId !== undefined &&
		set.sessionId !== sessionId &&
		ctx.dialogWaiters?.isAttended(set.id) === true
	);
}

/** True while the asking session can still get an answer. */
export function isAskingSessionLive(
	ctx: Pick<DialogContext, "terminalAgentStore" | "dialogWaiters">,
	set: QuestionSet,
): boolean {
	return (
		ctx.dialogWaiters?.isAttended(set.id) === true ||
		isRecordedAgentLive(ctx.terminalAgentStore, set)
	);
}

/** Withdraws every open window of a terminal: its session went on without an answer, or ended. */
export function cancelDialogs(
	ctx: DialogContext,
	{ sessionId, ...target }: SessionEventTarget,
): Promise<void> {
	return changeDialogs(ctx, target, (set, now) =>
		isHeldByAnotherSession(ctx, set, sessionId) ? null : cancelled(set, now),
	);
}

/** Withdraws the windows of an agent that no longer runs in its terminal. */
export function cancelDialogsOfEarlierAgents(
	ctx: DialogContext,
	{ sessionId, ...target }: SessionEventTarget,
): Promise<void> {
	return changeDialogs(ctx, target, (set, now) =>
		isRecordedAgentLive(ctx.terminalAgentStore, set) ||
		isHeldByAnotherSession(ctx, set, sessionId)
			? null
			: cancelled(set, now),
	);
}
