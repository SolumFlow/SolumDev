import type { Hono } from "hono";
import { verifyAttributionToken } from "../../../terminal-agents/attribution-token";
import {
	closeAnsweredDialog,
	type DialogContext,
	dismissDialog,
	findDialog,
	openDialog,
} from "./dialog-questions";
import type { DialogWaiters } from "./dialog-waiters";
import {
	type DialogWindow,
	dialogHookOutput,
	parseDialogWindow,
} from "./dialog-window";
import type { QuestionSet } from "./questions-file";

export const MOCK_UP_QUESTION_PATH = "/hooks/mock-up-question";

const MAX_WINDOW_BYTES = 64 * 1024;
/** The hook of an answered window repeats the questions in its result. */
const MAX_ANSWERED_BYTES = 256 * 1024;
const DEFAULT_WAIT_MS = 25_000;

interface MockUpQuestionRouteOptions {
	app: Hono;
	ctx: DialogContext & { dialogWaiters: DialogWaiters };
	waitMs?: number;
}

/** What the app answered while the hook was between two polls. */
function answersFromApp(set: QuestionSet): string[] | undefined {
	return set.status === "answered" && set.answeredFrom !== "session"
		? set.answers
		: undefined;
}

async function readWindow(request: Request): Promise<DialogWindow | null> {
	try {
		return parseDialogWindow(await request.json());
	} catch {
		return null;
	}
}

/**
 * The hook of a Claude question window reports here. The token of its own
 * terminal is its only right: with it a caller can show and close mock-up
 * questions of that terminal. Status codes carry the outcome, because a shell
 * script reads them: 200 with what it must print or do, 204 for nothing to
 * do yet, 410 for a closed window.
 */
export function registerMockUpQuestionRoute({
	app,
	ctx,
	waitMs = DEFAULT_WAIT_MS,
}: MockUpQuestionRouteOptions): void {
	app.post(`${MOCK_UP_QUESTION_PATH}/:step`, async (c) => {
		const step = c.req.param("step");
		const terminalId = c.req.header("x-superset-terminal-id") ?? "";
		const token = c.req.header("x-superset-attribution-token");
		if (!terminalId || !verifyAttributionToken(terminalId, token))
			return c.body(null, 401);
		const size = Number(c.req.header("content-length"));
		const limit = step === "answered" ? MAX_ANSWERED_BYTES : MAX_WINDOW_BYTES;
		if (!(size > 0 && size <= limit)) return c.body(null, 413);
		const signal = c.req.raw.signal;
		const window = await readWindow(c.req.raw);
		if (!window || ctx.terminalAgentStore.hasChat(terminalId))
			return c.body(null, 204);

		if (step === "open") {
			const set = await openDialog(ctx, terminalId, window);
			return set ? c.json({ id: set.id }) : c.body(null, 404);
		}
		if (step === "answered") {
			await closeAnsweredDialog(ctx, terminalId, window);
			return c.body(null, 204);
		}
		if (step === "dismissed") {
			await dismissDialog(ctx, terminalId, window);
			return c.body(null, 204);
		}
		if (step !== "wait") return c.body(null, 404);
		if (window.sessionOnly) return c.body(null, 410);

		const set = await findDialog(ctx, terminalId, window.fingerprint);
		if (!set) return c.body(null, 410);
		const given = answersFromApp(set);
		if (given) return c.json(dialogHookOutput(window, given) as object);
		if (set.status !== "open" || set.dismissedAt !== undefined)
			return c.body(null, 410);
		const answers = await ctx.dialogWaiters.wait(set.id, {
			timeoutMs: waitMs,
			signal,
			onAttendedChanged: () =>
				ctx.eventBus.broadcastQuestionsChanged({
					workspaceId: set.workspaceId,
					occurredAt: Date.now(),
				}),
		});
		if (answers) return c.json(dialogHookOutput(window, answers) as object);
		return c.body(null, 204);
	});
}
