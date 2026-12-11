import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import command from "./command";

let addImpl: (input: unknown) => Promise<unknown> = async () => ({
	id: "a-1",
	notified: true,
});
const add = mock((input: unknown) => addImpl(input));
withLocalHostService("org-1", { "sessionActions.add": add as never });

const ENV_KEYS = ["SUPERSET_WORKSPACE_ID", "SUPERSET_TERMINAL_ID"] as const;
const saved = ENV_KEYS.map((key) => process.env[key]);
let dir = "";

const action = { title: "Publish the client", plan: "release", minutes: 5 };

async function file(content: string): Promise<string> {
	const path = join(dir, "action.json");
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
	add.mockClear();
	addImpl = async () => ({ id: "a-1", notified: true });
	dir = await mkdtemp(join(tmpdir(), "actions-add-"));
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

describe("actions add", () => {
	test("puts the action down for the calling terminal and prints its id", async () => {
		const result = await invoke({ file: await file(JSON.stringify(action)) });
		expect(add).toHaveBeenLastCalledWith({
			workspaceId: "ws-env",
			terminalId: "term-env",
			action,
		});
		expect(result.message).toContain("a-1");
	});

	test("the foreman puts one down for another session", async () => {
		await invoke({
			file: await file(JSON.stringify(action)),
			workspace: "ws-other",
			terminal: "term-other",
			createdBy: "voorman",
		});
		expect(add).toHaveBeenLastCalledWith({
			workspaceId: "ws-other",
			terminalId: "term-other",
			createdBy: "voorman",
			action,
		});
	});

	test("refuses JSON that is not one object", async () => {
		await expect(invoke({ file: await file("{nope") })).rejects.toThrow(
			"not valid JSON",
		);
		await expect(invoke({ file: await file("[]") })).rejects.toThrow(
			"one JSON object",
		);
		expect(add).not.toHaveBeenCalled();
	});

	test("names a host that is too old", async () => {
		addImpl = async () => {
			throw new Error('No procedure found on path "sessionActions.add"');
		};
		await expect(
			invoke({ file: await file(JSON.stringify(action)) }),
		).rejects.toThrow("too old for `paradev actions add`");
	});

	test("needs a session outside a Paradev terminal", async () => {
		delete process.env.SUPERSET_TERMINAL_ID;
		await expect(
			invoke({ file: await file(JSON.stringify(action)) }),
		).rejects.toThrow("No session to send the reply to");
	});
});
