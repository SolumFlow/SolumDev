import type { Question } from "./questions-file";

export function formatAnswerMessage(
	questions: Question[],
	answers: string[],
): string {
	const lines = questions.map(
		(question, index) =>
			`${index + 1}. ${question.header}: ${answers[index]?.trim() ?? ""}`,
	);
	return ["Answers to your questions (via Paradev):", ...lines].join("\n");
}
