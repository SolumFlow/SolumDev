import { create } from "zustand";

export const ANSWER_UNDO_MS = 8_000;
export const SENT_NOTICE_MS = 30_000;

export type AnswerSendResult =
	/** `to` is absent when the asking session got the answers. */
	| { status: "sent"; to?: "voorman" }
	/** `session-only`: the question window can only be answered in the session. */
	| { status: "session-gone" | "session-only"; message: string };

interface AnswerEntry {
	setId: string;
	workspaceId: string;
	/** The question headers, so undelivered answers can still be copied with context. */
	headers: string[];
	answers: string[];
	/** Answers to a question window; its row says when they did not arrive. */
	fromWindow?: boolean;
}

export type QueuedAnswer = AnswerEntry &
	(
		| { status: "pending" | "sending" }
		| { status: "sent"; to?: "voorman" }
		| { status: "session-gone" | "session-only" | "failed"; message: string }
	);

/** True while the asking session has, or is about to get, its answers. */
export function reachesSession(entry: QueuedAnswer): boolean {
	if (entry.status === "sent") return entry.to === undefined;
	return entry.status === "pending" || entry.status === "sending";
}

interface QuestionAnswersState {
	bySetId: Readonly<Record<string, QueuedAnswer>>;
	/** Waits `delayMs` so the answers can be taken back, then calls `send`. */
	queue: (
		entry: AnswerEntry,
		send: () => Promise<AnswerSendResult>,
		delayMs?: number,
	) => void;
	undo: (setId: string) => void;
	dismiss: (setId: string) => void;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

function clearTimer(setId: string) {
	const timer = timers.get(setId);
	if (timer !== undefined) clearTimeout(timer);
	timers.delete(setId);
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/**
 * Answers that wait out their undo window, are on their way, or just went.
 * Module scope, so closing the Sessions tab does not drop a queued answer.
 */
export const useQuestionAnswersStore = create<QuestionAnswersState>()(
	(set, get) => {
		const put = (entry: QueuedAnswer) =>
			set((state) => ({ bySetId: { ...state.bySetId, [entry.setId]: entry } }));
		const remove = (setId: string) => {
			clearTimer(setId);
			set((state) => {
				const { [setId]: _removed, ...rest } = state.bySetId;
				return { bySetId: rest };
			});
		};
		return {
			bySetId: {},
			queue: (entry, send, delayMs = ANSWER_UNDO_MS) => {
				clearTimer(entry.setId);
				put({ ...entry, status: "pending" });
				timers.set(
					entry.setId,
					setTimeout(async () => {
						timers.delete(entry.setId);
						if (get().bySetId[entry.setId]?.status !== "pending") return;
						put({ ...entry, status: "sending" });
						try {
							const result = await send();
							if (result.status === "sent") {
								put({ ...entry, status: "sent", to: result.to });
								timers.set(
									entry.setId,
									setTimeout(() => remove(entry.setId), SENT_NOTICE_MS),
								);
							} else {
								put({
									...entry,
									status: result.status,
									message: result.message,
								});
							}
						} catch (error) {
							put({ ...entry, status: "failed", message: errorText(error) });
						}
					}, delayMs),
				);
			},
			undo: (setId) => {
				if (get().bySetId[setId]?.status === "pending") remove(setId);
			},
			dismiss: remove,
		};
	},
);
