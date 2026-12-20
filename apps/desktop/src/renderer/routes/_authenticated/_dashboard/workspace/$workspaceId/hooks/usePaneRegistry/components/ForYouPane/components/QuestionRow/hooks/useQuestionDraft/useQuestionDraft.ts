import { useCallback } from "react";
import {
	type QuestionDraft,
	useQuestionDraftsStore,
} from "renderer/routes/_authenticated/_dashboard/stores/questionDraftsStore";
import {
	initialCardState,
	type QuestionCardState,
} from "../../../../../QuestionCard";

interface DraftedSet {
	id: string;
	questions: readonly unknown[];
	/** The answers the host kept; absent from hosts that predate it. */
	draft?: (string | null)[];
}

/** The answers chosen so far; they outlive the row, and `onSave` gets each change. */
export function useQuestionDraft(
	set: DraftedSet,
	onSave?: (answers: (string | null)[]) => void,
) {
	const total = set.questions.length;
	const { id, draft: kept } = set;
	const stored = useQuestionDraftsStore((store) => store.bySetId[id]);
	const put = useQuestionDraftsStore((store) => store.put);
	const current: QuestionDraft = stored ?? {
		...initialCardState(total, kept),
		own: null,
	};
	const setState = useCallback(
		(change: (state: QuestionCardState) => QuestionCardState) => {
			const before =
				useQuestionDraftsStore.getState().bySetId[id] ??
				initialCardState(total, kept);
			const next = change(before);
			put(id, { index: next.index, answers: next.answers, own: null });
			if (next.answers.some((answer, at) => answer !== before.answers[at])) {
				onSave?.([...next.answers]);
			}
		},
		[id, total, kept, put, onSave],
	);
	const setOwn = useCallback(
		(own: string | null) => {
			const before =
				useQuestionDraftsStore.getState().bySetId[id] ??
				initialCardState(total, kept);
			put(id, { index: before.index, answers: before.answers, own });
		},
		[id, total, kept, put],
	);
	return { state: current, setState, own: current.own, setOwn };
}
