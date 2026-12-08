import { expect, test } from "bun:test";
import { formatAnswerMessage } from "./format-answer-message";

test("puts every answer on its own numbered line under one heading", () => {
	const options = [{ label: "a" }, { label: "b" }];
	expect(
		formatAnswerMessage(
			[
				{ header: "Maximum", question: "How many?", options },
				{ header: "Old mail", question: "Which mail?", options },
			],
			["50 rules", "  Only new mail "],
		),
	).toBe(
		[
			"Answers to your questions (via Paradev):",
			"1. Maximum: 50 rules",
			"2. Old mail: Only new mail",
		].join("\n"),
	);
});
