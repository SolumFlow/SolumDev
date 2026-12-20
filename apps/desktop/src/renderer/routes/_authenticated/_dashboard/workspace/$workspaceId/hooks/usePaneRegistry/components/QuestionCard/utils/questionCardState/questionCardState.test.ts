import { describe, expect, test } from "bun:test";
import {
	answerAllRecommended,
	chooseAnswer,
	goTo,
	initialCardState,
	isComplete,
	isSummary,
	nextOpenIndex,
} from "./questionCardState";

const questions = [
	{ options: [{ label: "50", recommended: true }, { label: "100" }] },
	{ options: [{ label: "Yes" }, { label: "No" }] },
	{ options: [{ label: "Now", recommended: true }, { label: "Later" }] },
];

describe("question card state", () => {
	test("choosing moves to the next open question, then to the summary", () => {
		let state = initialCardState(3);
		state = chooseAnswer(state, "100");
		expect(state.index).toBe(1);
		state = chooseAnswer(goTo(state, 2), "Later");
		expect(state.index).toBe(1);
		state = chooseAnswer(state, "No");
		expect(isSummary(state)).toBe(true);
		expect(isComplete(state)).toBe(true);
		expect(state.answers).toEqual(["100", "No", "Later"]);
	});

	test("kept answers open at the first question without one", () => {
		expect(initialCardState(3, ["50", null, "Now"])).toEqual({
			index: 1,
			answers: ["50", null, "Now"],
		});
		expect(isSummary(initialCardState(2, ["50", "Yes"]))).toBe(true);
		expect(initialCardState(2, ["50"]).answers).toEqual([null, null]);
	});

	test("changing an answer from the summary returns to the summary", () => {
		const done = { index: 3, answers: ["50", "Yes", "Now"] };
		const changed = chooseAnswer(goTo(done, 1), "No");
		expect(isSummary(changed)).toBe(true);
		expect(changed.answers[1]).toBe("No");
	});

	test("answer all recommended fills only open questions with a recommendation", () => {
		const state = answerAllRecommended(
			{ index: 0, answers: [null, null, "Later"] },
			questions,
		);
		expect(state.answers).toEqual(["50", null, "Later"]);
		expect(state.index).toBe(1);
		const all = answerAllRecommended(
			{ index: 1, answers: [null, "Yes", null] },
			questions,
		);
		expect(isSummary(all)).toBe(true);
	});

	test("next open index wraps around and ends on the summary", () => {
		expect(nextOpenIndex([null, "a", "b"], 2)).toBe(0);
		expect(nextOpenIndex(["a", "b"], 0)).toBe(2);
	});
});
