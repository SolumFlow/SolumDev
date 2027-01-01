import type { KeyboardEvent } from "react";
import type { SessionQuestionSet } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import {
	chooseAnswer,
	goTo,
	isComplete,
	isSummary,
} from "../../../../../QuestionCard";
import { useQuestionDraft } from "../useQuestionDraft";

/** The question in view and the answers chosen so far. One question goes out at once, more go together at the end. */
export function useAnswerForm(
	set: SessionQuestionSet,
	onSend: (answers: string[]) => void,
	onSaveDraft?: (answers: (string | null)[]) => void,
) {
	const { questions } = set;
	const { state, setState, own, setOwn } = useQuestionDraft(set, onSaveDraft);
	const question = isSummary(state) ? null : (questions[state.index] ?? null);
	const complete = isComplete(state);
	const answer = (label: string) => {
		if (questions.length === 1) onSend([label]);
		else setState((current) => chooseAnswer(current, label));
	};
	return {
		questions,
		question,
		index: state.index,
		answers: state.answers,
		complete,
		own,
		setOwn,
		answer,
		show: (index: number) => setState((current) => goTo(current, index)),
		send: () => {
			if (!complete) return;
			onSend(state.answers.filter((value): value is string => value !== null));
		},
		onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
			if (!question) return;
			if (event.metaKey || event.ctrlKey || event.altKey) return;
			if (
				event.target instanceof HTMLInputElement ||
				event.target instanceof HTMLTextAreaElement
			)
				return;
			if (!/^[1-4]$/.test(event.key)) return;
			const option = question.options[Number(event.key) - 1];
			if (!option) return;
			answer(option.label);
			event.preventDefault();
		},
	};
}

export type AnswerFormState = ReturnType<typeof useAnswerForm>;
