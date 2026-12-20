import { create } from "zustand";

export interface QuestionDraft {
	/** The question on screen; equal to the question count on the summary. */
	index: number;
	answers: ReadonlyArray<string | null>;
	/** An answer the user is typing; null while the options are on screen. */
	own: string | null;
}

interface QuestionDraftsState {
	bySetId: Readonly<Record<string, QuestionDraft>>;
	put: (setId: string, draft: QuestionDraft) => void;
	clear: (setId: string) => void;
}

/**
 * Where the user is in each open set of questions. Module scope, so a row that
 * closes with its tab opens again at the same place; the host keeps the chosen
 * answers for after a restart.
 */
export const useQuestionDraftsStore = create<QuestionDraftsState>()((set) => ({
	bySetId: {},
	put: (setId, draft) =>
		set((state) => ({ bySetId: { ...state.bySetId, [setId]: draft } })),
	clear: (setId) =>
		set((state) => {
			const { [setId]: _removed, ...rest } = state.bySetId;
			return { bySetId: rest };
		}),
}));
