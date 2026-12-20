import type { Question, QuestionSet } from "./questions-file";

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

/** The voorman never saw the questions, so he gets each one in full with its answer. */
export function formatAnswerMessageForVoorman(
	set: Pick<
		QuestionSet,
		"questions" | "askedAt" | "reported" | "workspaceId" | "terminalId"
	>,
	answers: string[],
	workspace: { name: string | null; branch: string | null } | undefined,
): string {
	const name = workspace?.name || workspace?.branch || set.workspaceId;
	const branch =
		workspace?.branch && workspace.branch !== name
			? `, branch ${workspace.branch}`
			: "";
	const plan = set.reported
		? [
				`Plan: ${set.reported.plan}${set.reported.phase === null ? "" : `, phase ${set.reported.phase}`}`,
			]
		: [];
	const answered = set.questions.flatMap((question, index) => [
		"",
		`${index + 1}. ${question.header}: ${question.question}`,
		...(question.why ? [`   Why it was asked: ${question.why}`] : []),
		...(question.link
			? [`   Link: ${question.link.label}, ${question.link.url}`]
			: []),
		...(question.after ? [`   After the answer: ${question.after}`] : []),
		`   Answer of the user: ${answers[index]?.trim() ?? ""}`,
	]);
	return [
		"Answers of the user for a session that has stopped (via Paradev). You get them because you are the voorman of this project.",
		"",
		`Asked by: ${name}${branch} (workspace ${set.workspaceId}, terminal ${set.terminalId}) on ${new Date(set.askedAt).toISOString()}`,
		...plan,
		...answered,
		"",
		"Check if the work still needs these answers. If it does, give the questions and answers to the session that continues it, or start one with them. Do not ask the user these questions again.",
	].join("\n");
}
