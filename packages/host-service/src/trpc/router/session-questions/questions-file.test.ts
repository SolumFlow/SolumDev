import { afterEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	CLOSED_SET_RETENTION_MS,
	type QuestionSet,
	questionSchema,
	readQuestionSets,
	recommendedFirst,
	updateQuestionSets,
} from "./questions-file";

const roots: string[] = [];
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
	);
});

async function tempFile(): Promise<string> {
	const root = await mkdtemp(join(tmpdir(), "questions-file-"));
	roots.push(root);
	return join(root, "paradev", "questions.json");
}

const question = {
	header: "Maximum",
	question: "How many rules may a customer have?",
	options: [{ label: "100 rules" }, { label: "50 rules", recommended: true }],
};

function set(overrides: Partial<QuestionSet> = {}): QuestionSet {
	return {
		id: "set-1",
		workspaceId: "ws-1",
		terminalId: "term-1",
		askedAt: 1_000,
		askedBy: "agent",
		status: "open",
		questions: [question],
		...overrides,
	};
}

test("rejects more than four options and two recommended options", () => {
	const option = { label: "x" };
	expect(
		questionSchema.safeParse({ ...question, options: Array(5).fill(option) })
			.success,
	).toBe(false);
	expect(
		questionSchema.safeParse({
			...question,
			options: [
				{ label: "a", recommended: true },
				{ label: "b", recommended: true },
			],
		}).success,
	).toBe(false);
	expect(questionSchema.safeParse(question).success).toBe(true);
});

test("takes a link to what the question is about, https only", () => {
	const link = { label: "Mock-up", url: "https://app.example.com/page/a" };
	expect(questionSchema.parse({ ...question, link }).link).toEqual(link);
	expect(
		questionSchema.safeParse({
			...question,
			link: { ...link, url: "file:///mock-up.html" },
		}).success,
	).toBe(false);
});

test("puts the recommended option first", () => {
	expect(recommendedFirst(question).options.map((o) => o.label)).toEqual([
		"50 rules",
		"100 rules",
	]);
});

test("writes sets and reads them back; a missing file is empty", async () => {
	const path = await tempFile();
	expect(await readQuestionSets(path)).toEqual([]);
	await updateQuestionSets(path, async (sets) => ({
		sets: [...sets, set()],
		result: undefined,
	}));
	expect(await readQuestionSets(path)).toEqual([set()]);
});

test("drops closed sets after a day and keeps open ones", async () => {
	const path = await tempFile();
	const now = 10 * CLOSED_SET_RETENTION_MS;
	await updateQuestionSets(
		path,
		async () => ({
			sets: [
				set({ id: "open-old", askedAt: 0 }),
				set({ id: "answered-old", status: "answered", closedAt: 0 }),
				set({ id: "answered-new", status: "answered", closedAt: now - 1 }),
			],
			result: undefined,
		}),
		() => now,
	);
	expect((await readQuestionSets(path))?.map((s) => s.id)).toEqual([
		"open-old",
		"answered-new",
	]);
});

test("keeps an unreadable file aside instead of overwriting it", async () => {
	const path = await tempFile();
	await updateQuestionSets(path, async () => ({ sets: [], result: undefined }));
	await writeFile(path, "{not json");
	expect(await readQuestionSets(path)).toBeNull();
	await updateQuestionSets(path, async (sets) => ({
		sets: [...sets, set()],
		result: undefined,
	}));
	expect(await readFile(`${path}.broken`, "utf8")).toBe("{not json");
	expect(await readQuestionSets(path)).toEqual([set()]);
});

test("runs concurrent updates of one file one after the other", async () => {
	const path = await tempFile();
	await Promise.all(
		["a", "b", "c"].map((id) =>
			updateQuestionSets(path, async (sets) => ({
				sets: [...sets, set({ id })],
				result: undefined,
			})),
		),
	);
	expect((await readQuestionSets(path))?.map((s) => s.id).sort()).toEqual([
		"a",
		"b",
		"c",
	]);
});
