import { createHash } from "node:crypto";
import { z } from "zod";
import type { Question } from "./questions-file";

const optionSchema = z.object({
	label: z.string(),
	description: z.string().optional(),
});

const hookInputSchema = z.object({
	session_id: z.string().max(200).optional(),
	tool_name: z.literal("AskUserQuestion"),
	tool_input: z.looseObject({
		questions: z
			.array(
				z.looseObject({
					header: z.string().optional(),
					question: z.string().refine((text) => text.trim() !== ""),
					options: z.array(optionSchema.loose()).min(2).max(4),
					multiSelect: z.boolean().optional(),
				}),
			)
			.min(1)
			.max(4),
	}),
	tool_response: z.unknown().optional(),
});

const toolResponseSchema = z.object({
	answers: z.record(z.string(), z.string()),
});

type ToolInput = z.infer<typeof hookInputSchema>["tool_input"];

/** One question window of a Claude session, as its hook sent it. */
export interface DialogWindow {
	/** Tells the windows of one terminal apart; Claude sends no id for them. */
	fingerprint: string;
	/** The Claude session that opened the window. */
	sessionId?: string;
	/** The app gives one answer to a question, so it cannot answer this window. */
	sessionOnly: boolean;
	/** The questions within the limits of the list. */
	questions: Question[];
	toolInput: ToolInput;
	/** The answers in question order; null while the window is open. */
	answers: string[] | null;
}

const RECOMMENDED = /\s*\(recommended\)\s*$/i;
const FIRST_LINK = /https:\/\/[^\s<>"')\]]+/;

export function isMockUpHeader(header: string | undefined): boolean {
	return header?.toLowerCase().replace(/[\s\p{Pd}]/gu, "") === "mockup";
}

/** Cuts between words, so an address in the text is whole or absent. */
function shorten(text: string, max: number): string {
	const trimmed = text.trim();
	if (trimmed.length <= max) return trimmed;
	const head = trimmed.slice(0, max - 1);
	const lastSpace = head.search(/\s\S*$/);
	return `${(lastSpace > 0 ? head.slice(0, lastSpace) : head).trimEnd()}…`;
}

function toListQuestion(source: ToolInput["questions"][number]): Question {
	const question = shorten(source.question, 1000);
	const link = FIRST_LINK.exec(source.question)?.[0];
	const recommended = source.options.findIndex((option) =>
		RECOMMENDED.test(option.label),
	);
	return {
		header: shorten(source.header?.trim() || source.question, 40),
		question,
		...(link &&
		link.length <= 2000 &&
		URL.canParse(link) &&
		!question.includes(link)
			? { link: { label: "Mock-up", url: link } }
			: {}),
		options: source.options.map((option, index) => ({
			label: shorten(
				option.label.replace(RECOMMENDED, "").trim() || `${index + 1}`,
				100,
			),
			...(option.description?.trim()
				? { description: shorten(option.description, 300) }
				: {}),
			...(index === recommended ? { recommended: true } : {}),
		})),
	};
}

/** A chosen answer as the list names it. */
function withoutRecommended(
	question: ToolInput["questions"][number],
	answer: string,
): string {
	return question.options.some((option) => option.label === answer)
		? answer.replace(RECOMMENDED, "")
		: answer;
}

/** Null for anything but a window with a mock-up question in it. */
export function parseDialogWindow(body: unknown): DialogWindow | null {
	const parsed = hookInputSchema.safeParse(body);
	if (!parsed.success) return null;
	const { session_id, tool_input: toolInput, tool_response } = parsed.data;
	const { questions } = toolInput;
	if (!questions.some((question) => isMockUpHeader(question.header)))
		return null;
	const response = toolResponseSchema.safeParse(tool_response);
	return {
		fingerprint: createHash("sha256")
			.update(JSON.stringify(questions.map((question) => question.question)))
			.digest("hex"),
		...(session_id ? { sessionId: session_id } : {}),
		sessionOnly: questions.some((question) => question.multiSelect === true),
		questions: questions.map(toListQuestion),
		toolInput,
		answers: response.success
			? questions.map((question) =>
					shorten(
						withoutRecommended(
							question,
							response.data.answers[question.question] ?? "",
						),
						1000,
					),
				)
			: null,
	};
}

/** What the waiting hook prints: Claude closes the window and goes on with these answers. */
export function dialogHookOutput(
	window: DialogWindow,
	answers: string[],
): unknown {
	const originals = window.toolInput.questions.map((question, index) => {
		const answer = answers[index] ?? "";
		const option = window.questions[index]?.options.findIndex(
			(candidate) => candidate.label === answer,
		);
		const label =
			option === undefined ? undefined : question.options[option]?.label;
		return [question.question, label ?? answer] as const;
	});
	return {
		hookSpecificOutput: {
			hookEventName: "PermissionRequest",
			decision: {
				behavior: "allow",
				updatedInput: {
					...window.toolInput,
					answers: Object.fromEntries(originals),
				},
			},
		},
	};
}
