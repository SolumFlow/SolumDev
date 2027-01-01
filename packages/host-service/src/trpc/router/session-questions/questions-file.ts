import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { agentStartSchema } from "../../../terminal-agents/recorded-agent-start";
import { httpsUrl } from "../../../utils/https-url";

export const QUESTIONS_FILE = "paradev/questions.json";
export const MAX_QUESTIONS_FILE_BYTES = 256 * 1024;
export const CLOSED_SET_RETENTION_MS = 24 * 60 * 60 * 1000;

export const questionOptionSchema = z.object({
	label: z.string().trim().min(1).max(100),
	description: z.string().trim().max(300).optional(),
	recommended: z.boolean().optional(),
});

export const questionSchema = z
	.object({
		header: z.string().trim().min(1).max(40),
		question: z.string().trim().min(1).max(1000),
		why: z.string().trim().max(500).optional(),
		/** What the answer has to settle, for the report. */
		need: z.string().trim().max(300).optional(),
		/** What happens after the answer. */
		after: z.string().trim().max(300).optional(),
		/** What the user has to look at first, such as the page of a mock-up. */
		link: z
			.object({ label: z.string().trim().min(1).max(80), url: httpsUrl })
			.optional(),
		options: z.array(questionOptionSchema).min(2).max(4),
	})
	.refine(
		(question) =>
			question.options.filter((option) => option.recommended).length <= 1,
		{ message: "A question can have at most one recommended option" },
	);

export const questionsSchema = z.array(questionSchema).min(1).max(4);

/** The plan (folder or title) and phase a session reported when it made a record; they never move. */
export const reportedPlanSchema = z.object({
	plan: z.string().min(1).max(200),
	phase: z.number().int().nullable(),
});

export const askedBySchema = z.enum(["agent", "voorman"]);

export const questionSetSchema = z.object({
	id: z.string().min(1),
	workspaceId: z.string().min(1),
	terminalId: z.string().min(1),
	agent: agentStartSchema.nullish(),
	askedAt: z.number(),
	askedBy: askedBySchema,
	reported: reportedPlanSchema.nullish(),
	status: z.enum(["open", "answered", "cancelled"]),
	questions: questionsSchema,
	answers: z.array(z.string()).optional(),
	closedAt: z.number().optional(),
	/** Answers chosen so far and not sent; null for a question without one. */
	draft: z.array(z.string().nullable()).optional(),
	/** The user put the questions aside; they stay open but ask for no attention. */
	parkedAt: z.number().optional(),
	/** Absent: the asking session got the answers. */
	answeredTo: z.enum(["voorman"]).optional(),
	/** A question window in the session itself. Absent: a card made with `questions ask`. */
	source: z.enum(["dialog"]).optional(),
	/** The question window this record follows. */
	fingerprint: z.string().max(128).optional(),
	/** The Claude session that opened the window. */
	sessionId: z.string().max(200).optional(),
	/** The user closed the window without an answer. */
	dismissedAt: z.number().optional(),
	/** Absent: answered in the app. */
	answeredFrom: z.enum(["session"]).optional(),
});

const questionsFileSchema = z.object({
	sets: z.array(questionSetSchema),
});

export type Question = z.infer<typeof questionSchema>;
export type QuestionSet = z.infer<typeof questionSetSchema>;

export function questionsFilePath(gitDir: string): string {
	return join(gitDir, QUESTIONS_FILE);
}

/** The recommended option first, so the default answer is always option 1. */
export function recommendedFirst(question: Question): Question {
	const recommended = question.options.filter((option) => option.recommended);
	const rest = question.options.filter((option) => !option.recommended);
	return { ...question, options: [...recommended, ...rest] };
}

/** A missing file is empty. A file that cannot be read yields `null`. */
export async function readQuestionSets(
	path: string,
): Promise<QuestionSet[] | null> {
	const info = await stat(path).catch(() => null);
	if (!info) return [];
	if (!info.isFile() || info.size > MAX_QUESTIONS_FILE_BYTES) return null;
	try {
		const parsed = questionsFileSchema.safeParse(
			JSON.parse(await readFile(path, "utf8")),
		);
		return parsed.success ? parsed.data.sets : null;
	} catch {
		return null;
	}
}

function withoutExpired(sets: QuestionSet[], now: number): QuestionSet[] {
	return sets.filter(
		(set) =>
			set.status === "open" ||
			(set.closedAt ?? set.askedAt) > now - CLOSED_SET_RETENTION_MS,
	);
}

async function writeQuestionSets(
	path: string,
	sets: QuestionSet[],
): Promise<void> {
	await mkdir(dirname(path), { recursive: true });
	const temporary = `${path}.${randomUUID()}.tmp`;
	await writeFile(temporary, `${JSON.stringify({ sets }, null, "\t")}\n`);
	await rename(temporary, path);
}

const updatesInFlight = new Map<string, Promise<unknown>>();

/**
 * Read, change and write the file, one update per path at a time: the
 * workspaces of a project that share its primary checkout share this file.
 * A file that cannot be read is kept aside as `.broken`, not overwritten.
 */
export function updateQuestionSets<T>(
	path: string,
	change: (sets: QuestionSet[]) => Promise<{ sets: QuestionSet[]; result: T }>,
	now: () => number = Date.now,
): Promise<T> {
	const previous = updatesInFlight.get(path) ?? Promise.resolve();
	const task = previous.then(async () => {
		let sets = await readQuestionSets(path);
		if (sets === null) {
			await rename(path, `${path}.broken`);
			sets = [];
		}
		const changed = await change(sets);
		await writeQuestionSets(path, withoutExpired(changed.sets, now()));
		return changed.result;
	});
	const settled = task
		.catch(() => undefined)
		.finally(() => {
			if (updatesInFlight.get(path) === settled) updatesInFlight.delete(path);
		});
	updatesInFlight.set(path, settled);
	return task;
}
