export interface CardQuestion {
	options: ReadonlyArray<{ label: string; recommended?: boolean }>;
}

export interface QuestionCardState {
	/** The question on screen; equal to the question count on the summary. */
	index: number;
	answers: ReadonlyArray<string | null>;
}

/** Starts at the first question without an answer; `draft` holds the answers kept from before. */
export function initialCardState(
	questionCount: number,
	draft?: ReadonlyArray<string | null>,
): QuestionCardState {
	const answers =
		draft?.length === questionCount ? draft : Array(questionCount).fill(null);
	return { index: nextOpenIndex(answers, -1), answers };
}

export function isSummary(state: QuestionCardState): boolean {
	return state.index >= state.answers.length;
}

export function isComplete(state: QuestionCardState): boolean {
	return state.answers.every((answer) => answer !== null);
}

/** The first unanswered question after `from`, wrapping around, or the summary. */
export function nextOpenIndex(
	answers: ReadonlyArray<string | null>,
	from: number,
): number {
	for (let step = 1; step <= answers.length; step++) {
		const index = (from + step) % answers.length;
		if (answers[index] === null) return index;
	}
	return answers.length;
}

export function chooseAnswer(
	state: QuestionCardState,
	answer: string,
): QuestionCardState {
	if (isSummary(state)) return state;
	const answers = state.answers.map((current, index) =>
		index === state.index ? answer : current,
	);
	return { answers, index: nextOpenIndex(answers, state.index) };
}

export function goTo(
	state: QuestionCardState,
	index: number,
): QuestionCardState {
	return {
		...state,
		index: Math.max(0, Math.min(index, state.answers.length)),
	};
}

export function recommendedLabel(question: CardQuestion): string | null {
	return question.options.find((option) => option.recommended)?.label ?? null;
}

/** Fills every open question that has a recommended option, then shows the summary when all are answered. */
export function answerAllRecommended(
	state: QuestionCardState,
	questions: ReadonlyArray<CardQuestion>,
): QuestionCardState {
	const answers = state.answers.map(
		(answer, index) =>
			answer ?? recommendedLabel(questions[index] ?? { options: [] }),
	);
	const firstOpen = answers.indexOf(null);
	return { answers, index: firstOpen === -1 ? answers.length : firstOpen };
}
