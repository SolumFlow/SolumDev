import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import command from "./command";

let askImpl: (input: unknown) => Promise<unknown> = async () => ({
	id: "q-1",
	notified: true,
});
const ask = mock((input: unknown) => askImpl(input));
withLocalHostService("org-1", { "sessionQuestions.ask": ask as never });

const ENV_KEYS = ["SUPERSET_WORKSPACE_ID", "SUPERSET_TERMINAL_ID"] as const;
const saved = ENV_KEYS.map((key) => process.env[key]);
let dir = "";

const questions = [
	{
		header: "Colour",
		question: "Red or blue?",
		options: [{ label: "Red" }, { label: "Blue", recommended: true }],
	},
];

async function file(content: string): Promise<string> {
	const path = join(dir, "questions.json");
	await writeFile(path, content);
	return path;
}

type Output = { message?: string; data?: unknown };

async function invoke(options: Record<string, unknown>): Promise<Output> {
	return (await command.run({
		ctx: { config: { organizationId: "org-1" }, bearer: "bearer" } as never,
		args: {} as never,
		options: options as never,
		signal: new AbortController().signal,
	})) as Output;
}

beforeEach(async () => {
	ask.mockClear();
	askImpl = async () => ({ id: "q-1", notified: true });
	dir = await mkdtemp(join(tmpdir(), "questions-ask-"));
	process.env.SUPERSET_WORKSPACE_ID = "ws-env";
	process.env.SUPERSET_TERMINAL_ID = "term-env";
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
	ENV_KEYS.forEach((key, i) => {
		if (saved[i] === undefined) delete process.env[key];
		else process.env[key] = saved[i];
	});
});

describe("questions ask", () => {
	test("asks for the calling terminal and tells the agent to end its turn", async () => {
		const result = await invoke({
			file: await file(JSON.stringify({ questions })),
		});
		expect(ask).toHaveBeenLastCalledWith({
			workspaceId: "ws-env",
			terminalId: "term-env",
			questions,
		});
		expect(result.message).toContain("End your turn");
		expect(result.data).toMatchObject({ id: "q-1", terminalId: "term-env" });
	});

	test("points an agent to its own session, but not the foreman", async () => {
		const input = await file(JSON.stringify({ questions }));
		const own = await invoke({ file: input });
		expect(own.data).toMatchObject({
			warning: expect.stringContaining("AskUserQuestion"),
		});
		const foreman = await invoke({ file: input, askedBy: "voorman" });
		expect(foreman.data).not.toHaveProperty("warning");
	});

	test("the foreman asks for another session", async () => {
		await invoke({
			file: await file(JSON.stringify({ questions })),
			workspace: "ws-other",
			terminal: "term-other",
			askedBy: "voorman",
		});
		expect(ask).toHaveBeenLastCalledWith({
			workspaceId: "ws-other",
			terminalId: "term-other",
			askedBy: "voorman",
			questions,
		});
	});

	test("reports JSON that is not valid or has no questions", async () => {
		await expect(invoke({ file: await file("{nope") })).rejects.toThrow(
			"not valid JSON",
		);
		await expect(
			invoke({ file: await file(JSON.stringify({ q: [] })) }),
		).rejects.toThrow('"questions" array');
		expect(ask).not.toHaveBeenCalled();
	});

	test("shows the host's validation as one line per problem", async () => {
		askImpl = async () => {
			throw new Error(
				JSON.stringify([
					{
						path: ["questions", 0, "options"],
						message: "Too big: expected array to have <=4 items",
					},
				]),
			);
		};
		const error = await invoke({
			file: await file(JSON.stringify({ questions })),
		}).catch((caught: unknown) => caught);
		expect(error).toMatchObject({
			message: "The questions are not valid",
			suggestion: expect.stringContaining(
				"questions.0.options: Too big: expected array to have <=4 items",
			),
		});
	});

	test("names a host that is too old", async () => {
		askImpl = async () => {
			throw new Error('No procedure found on path "sessionQuestions.ask"');
		};
		await expect(
			invoke({ file: await file(JSON.stringify({ questions })) }),
		).rejects.toThrow("too old for `paradev questions ask`");
	});

	test("needs a session outside a Paradev terminal", async () => {
		delete process.env.SUPERSET_TERMINAL_ID;
		await expect(
			invoke({ file: await file(JSON.stringify({ questions })) }),
		).rejects.toThrow("No session to send the answers to");
	});
});
